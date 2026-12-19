import bpy as b, math, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
out=os.path.abspath("public/")
def material(name,color,metal=.35,glow=0):
 m=b.data.materials.new(name); m.use_nodes=True
 p=m.node_tree.nodes.get("Principled BSDF")
 c=tuple((x/255)**2.2 for x in bytes.fromhex(color))+(1,)
 m.diffuse_color=c
 p.inputs['Base Color'].default_value=c
 p.inputs['Metallic'].default_value=metal
 p.inputs['Roughness'].default_value=.38
 p.inputs['Emission Color'].default_value=c
 p.inputs['Emission Strength'].default_value=glow
 return m
steel=material("steel","62656a",.62)
black=material("rubber","20242a")
armor=material("ceramic","cecec5",.26)
paint=material("team","079ab8",.32)
light=material("optic","ffad30",0,4)
gold=material("hazard","ffb42d",.18,.12)
chrome=material("machined","abb4bc",.83)
chrome.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value=.24
def piece(pos,size,m,bevel=.03,rot=0,cylinder=False):
 if cylinder:b.ops.mesh.primitive_cylinder_add(vertices=10,radius=.5,depth=1,location=pos)
 else:b.ops.mesh.primitive_cube_add(size=1,location=pos)
 o=b.context.object;o.dimensions=size;b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 o.rotation_euler.x=rot
 o.data.materials.append(m)
 if bevel:
  mod=o.modifiers.new("edge","BEVEL");mod.width=bevel;mod.segments=1
  b.ops.object.modifier_apply(modifier=mod.name)
def join(name):
 b.ops.object.select_all(action='SELECT')
 for ob in b.context.scene.objects:
  if ob.name in ('body','left','right'):ob.select_set(False)
 b.ops.object.join()
 o=b.context.object;o.name=name;b.ops.object.origin_set(type='ORIGIN_CURSOR')
 b.ops.object.transform_apply(location=False,rotation=True,scale=False)
# Forward is +Y, matching the original walker. Keep the animated parts separate.
# Foundry reference: assets/concepts/foundry.jpg. Blender +Y is the nose.
def beam(a, end, width, depth, mat, bevel=.02, round=False):
 a, end=Vector(a), Vector(end)
 piece((a+end)*.5,(width,depth,(end-a).length),mat,bevel,cylinder=round)
 obj=b.context.object
 obj.rotation_euler=(end-a).to_track_quat('Z','Y').to_euler()

def plate(points,thickness,mat):
 # Outlined plates permit swept edges, unlike bevelled blocks.
 mesh=b.data.meshes.new('shell')
 n=len(points)
 verts=points+[(x,y,z-thickness) for x,y,z in points]
 faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
 faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
 mesh.from_pydata(verts,[],faces)
 obj=b.data.objects.new('shell',mesh)
 b.context.collection.objects.link(obj)
 b.context.view_layer.objects.active=obj
 b.ops.object.select_all(action='DESELECT')
 obj.select_set(True)
 b.ops.object.mode_set(mode='EDIT')
 b.ops.mesh.select_all(action='SELECT')
 b.ops.mesh.normals_make_consistent(inside=False)
 b.ops.object.mode_set(mode='OBJECT')
 mesh.materials.append(mat)
 edge=obj.modifiers.new('rim','BEVEL')
 edge.width=.018;edge.segments=1
 b.ops.object.modifier_apply(modifier=edge.name)

# Connect ordered cross sections, sharing vertices along each ring.
def loft(rings,mat,caps=(True,True)):
 n=len(rings[0]);end=n*(len(rings)-1)
 faces=[]
 if caps[0]:faces.append(tuple(reversed(range(n))))
 if caps[1]:faces.append(tuple(range(end,end+n)))
 for i in range(end):
  j=i+1 if (i+1)%n else i+1-n
  faces.append((i,j,j+n,i+n))
 mesh=b.data.meshes.new('panel')
 mesh.from_pydata([v for ring in rings for v in ring],[],faces)
 mesh.materials.append(mat)
 obj=b.data.objects.new('panel',mesh)
 b.context.collection.objects.link(obj)
 b.context.view_layer.objects.active=obj

def shaft(x,y,z,profile,mat,n=10,forward=False,caps=(False,False)):
 angles=[math.tau*(i+.5)/n for i in range(n)]
 def point(d,r,a):
  u,v=r*math.cos(a),r*math.sin(a)
  return (x+v,y+d,z+u) if forward else (x+d,y+u,z+v)
 loft([[point(d,r,a) for a in angles] for d,r in sorted(profile)],mat,caps)

def shell(sections,mat,x0=0):
 rings=[]
 for y,w,base,top,c in sections:
  rings.append([(x0+x,y,z) for x,z in [
   (-w+c,top),(w-c,top),(w,top-c),(w,base+c),
   (w-c,base),(-w+c,base),(-w,base+c),(-w,top-c)]])
 loft(rings,mat)

def marking(center, across, up, mat):
 # Flush paint and recessed details, wound for the outward face.
 c,u,v=map(Vector,(center,across,up))
 loft([[c+(i*u+j*v)*.5 for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]],mat,(False,True))

def warning(x,y,z,width):
 marking((x,y,z),(-width,0,0),(0,0,.055),black)
 for i in range(-2,3):
  marking((x+i*width*.172,y+.002,z),(-width*.085,0,0),(.027,0,.053),gold)

def grille(x,y,z,w,d,count=5):
 piece((x,y,z),(w,d,.026),steel,.006)
 piece((x,y,z+.014),(w*.84,d*.91,.009),black,0)
 for i in range(count):
  piece((x,y+d*.83*((i+.5)/count-.5),z+.023),(w*.75,d*.35/count,.014),steel,0,-.25)

def hatch(x,y,z,width,depth,mat):
 # Stepped gasket, lid and four countersunk fasteners.
 piece((x,y,z),(width,depth,.031),black,.01)
 piece((x,y,z+.015),(width-.018,depth-.018,.021),mat,.009)
 for side in [-1,1]:
  for end in [-1,1]:
   piece((x+side*(width*.5-.036),y+end*(depth*.5-.037),z+.026),(.022,.022,.006),steel,0)

def cover(center,across,along,mat,bolts=True):
 # Chamfered inspection panel in an arbitrary plane. Rim, gasket and screw heads
 # share the local axes, including on the sloping bonnet and kneepads.
 c,u,v=map(Vector,(center,across,along))
 n=u.cross(v).normalized()
 def rim(k,d):
  return [c+n*d+(u*i+v*j)*k for i,j in [
   (-.36,-.5),(.36,-.5),(.5,-.36),(.5,.36),(.36,.5),(-.36,.5),(-.5,.36),(-.5,-.36)]]
 loft([rim(1,0),rim(.96,.009)],black,(False,True))
 loft([rim(.9,.01),rim(.82,.021)],mat,(False,True))
 if bolts:
  for i in [-.32,.32]:
   for j in [-.32,.32]:
    marking(c+u*i+v*j+n*.023,u.normalized()*.02,v.normalized()*.02,steel)

def strut(a,b,width,depth,m):
 # Flared shoulders and a tapered ankle.
 a,b=Vector(a),Vector(b)
 v=(b-a).cross(Vector((1,0,0))).normalized()*depth*.5
 u=v.cross(b-a).normalized()*width*.5
 rings=[]
 for t,k in [(0,.96),(.26,1.06),(.86,.79),(1,.72)]:
  rings.append([a.lerp(b,t)+k*(i*u+j*v) for i,j in [
   (-.73,-1),(.73,-1),(1,-.72),(1,.72),(.73,1),(-.73,1),(-1,.72),(-1,-.72)]])
 loft(rings,m)

def undercarriage(x,t,s,hip,knee,hock,ankle):
 hip,knee,hock,ankle=map(Vector,(hip,knee,hock,ankle))
 strut(hip,knee,t,t*.99,armor)
 strut(knee,hock,t*.64,t*.54,steel)
 strut(hock,ankle,t*.83,t*.79,armor)
 for a,b1,depth in [(hip,knee,.51),(hock,ankle,.41)]:
  axis=b1-a
  u=Vector((t*.84,0,0))
  front=u.cross(axis).normalized()
  cover(a.lerp(b1,.38)+front*(t*depth+.005),u,axis*.58-front*t*.135,armor)
  marking(a.lerp(b1,.215)+front*(t*depth+.043),u*.55,axis.normalized()*.042,steel)
 # Parallel piston rods, visible in the open rear of the linkage.
 for side in [-1,1]:
  a=hip+Vector((t*.28*side,-.075,-.07))
  c=hock+Vector((t*.28*side,-.01,.035))
  beam(a,a.lerp(c,.53),.089,.089,steel,0,True)
  beam(a.lerp(c,.53),c,.054,.054,chrome,0,True)
  beam(a.lerp(c,.48),a.lerp(c,.6),.1,.1,black,0,True)
 for j,(a,r) in enumerate(zip([hip,knee,hock,ankle],[.552,.406,.358,.311])):
  _,y,z=a
  w=t*(.56 if j<2 else .444);r*=t
  shaft(x,y,z,[(-w,r),(w,r)],black,12,caps=(True,True))
  shaft(x,y,z,[(s*w,r*.89),(s*(w+.031),r*.79)],steel,12,caps=(s<0,s>0))
  shaft(x,y,z,[(s*(w+.031),r*.59),(s*(w+.045),r*.55)],chrome,12,caps=(s<0,s>0))
  marking((x+s*(w+.047),y,z),(0,s*r*.66,r*.46),(0,-s*.009,.013),black)
 # Floating knee cover, ankle collar and articulated split toe.
 y=knee.y+t*.49
 piece((x,y-.055,knee.z),(t*.79,.137,t*.83),steel,.03)
 cover((x,y+.016,knee.z),(-t*.96,0,0),(0,.032,t*.917),paint if kind=='walker' else armor)
 warning(x,y+.047,knee.z+.029,t*.6)
 piece((x,ankle.y+.055,.196),(t*.82,.137,.083),steel,.014,-.36)
 piece((x,ankle.y-.061,.071),(t*.984,.474,.142),black,.029)
 shell([(ankle.y-.348,t*.375,.01,.077,.019),(ankle.y-.191,t*.435,.008,.193,.035),
        (ankle.y-.118,t*.404,.01,.145,.029)],steel,x)
 for side in [-1,1]:
  tx=x+t*.339*side
  shell([(ankle.y+.04,t*.222,.007,.125,.018),(ankle.y+.22,t*.237,.005,.161,.022),
         (ankle.y+.401,t*.203,.006,.076,.016)],steel,tx)
  beam((tx,ankle.y+.202,.154),(tx,ankle.y+.382,.071),t*.339,.038,armor,.008)
  marking((tx,ankle.y+.403,.036),(-t*.309,0,0),(0,0,.032),black)
 join('left' if s==-1 else 'right')

def chassis(scout):
 # Overlapping angled cheek plates enclose the engine and undercarriage.
 shaft(0,-.09,1.27,[(-.57,.167),(.57,.167)],black,12,caps=(True,True))
 shell([(-.48,.213,1.135,1.378,.047),(-.205,.276,1.034,1.455,.069),
        (.156,.233,1.045,1.404,.057),(.29,.176,1.115,1.343,.051)],armor)
 cover((0,.291,1.23),(-.24,0,0),(0,0,.175),steel)
 cover((0,-.483,1.262),(.265,0,0),(0,0,.172),steel)
 for i in range(4):marking((0,-.508,1.215+i*.033),(.16,0,0),(0,0,.019),black)
 piece((0,-.06,1.62),(1.07,1.29,.71),black,.16)
 piece((0,-.17,1.82),(1.14,1.07,.61),armor,.15)
 piece((0,-.14,2.08),(.72,.93,.18),paint,.055)
 piece((0,-.45,2.17),(.46,.35,.09),black,.025)
 nose=1.12 if scout else .85
 # Layered sloped cockpit, with an inset sight wrapping around the chin.
 shell([(.04,.47,1.49,2.09,.09),(nose-.18,.347,1.42,1.81,.07),
        (nose+.055,.195,1.44,1.78,.038)],black)
 shell([(.03,.49,1.47,1.93,.08),(nose-.2,.384,1.394,1.69,.055),
        (nose+.076,.169,1.423,1.623,.046)],armor)
 shell([(.015,.455,1.949,2.149,.07),(.35,.425,1.858,2.1,.08),
        (nose-.12,.335,1.735,1.886,.045),(nose+.115,.186,1.719,1.81,.028)],armor)
 piece((0,nose+.068,1.671),(.36,.051,.042),light,.009)
 piece((0,nose+.085,1.485),(.208,.023,.043),steel,0)
 cover((0,(nose+.23)*.5,1.994),(.463,0,0),(0,nose-.47,-.214),armor)
 cover((0,nose-.003,1.854),(.285,0,0),(0,.216,-.07),armor)
 cover((0,-.715,1.907),(.285,0,0),(0,0,.36),paint)
 for j in range(5):marking((0,-.74,1.816+j*.038),(.19,0,0),(0,0,.023),black)
 hatch(0,-.018,2.175,.436,.364,paint)
 grille(0,-.447,2.218,.399,.285)
 for s in [-1,1]:
  shell([(.063,.15,1.492,1.867,.05),(nose-.24,.114,1.453,1.736,.043),
         (nose-.096,.069,1.469,1.649,.025)],armor,s*.364)
  cover((s*.493,(nose-.17)*.5,1.639),(-s*.037,s*(nose-.331),-s*.111),(0,0,.183),armor)
  piece((s*.34,nose-.097,1.561),(.18,.083,.162),steel,.02)
  warning(s*.34,nose-.053,1.56,.161)
  piece((s*.41,-.162,2.113),(.182,.708,.085),armor,.02)
  grille(s*.41,-.18,2.159,.137,.332)
  piece((s*.354,-.69,1.649),(.452,.24,.628),armor,.076)
  if not scout:
   shaft(s*.307,0,1.448,[(-1.012,.124),(-.937,.147),(-.78,.147)],steel,12,True,(True,False))
   shaft(s*.307,0,1.448,[(-1.019,.096),(-1.011,.096)],black,12,True,(True,False))
  piece((s*.35,-.72,1.75),(.39,.25,.47),steel,.055)
  piece((s*.35,-.86,1.75),(.28,.06,.34),black,.03)
  for i in range(6):piece((s*.35,-.898,1.625+i*.049),(.21,.02,.019),steel if scout else gold,0)
  cover((s*.354,-.688,1.967),(.274,0,0),(0,.216,0),armor)
  if not scout:shaft(s*.307,0,1.448,[(-.961,.149),(-.936,.149)],chrome,12,True)
  if scout:
   # Swept delta wings, split cyan tail fins and cheek-mounted autocannons.
   shell([(-.607,.13,1.761,2.088,.052),(-.336,.182,1.716,2.142,.062),
          (.096,.17,1.707,2.126,.055),(.248,.124,1.761,2.066,.047)],paint,s*.57)
   cover((s*.747,-.103,1.946),(-s*.012,s*.389,0),(0,0,.205),armor)
   piece((s*.57,.24,1.92),(.22,.08,.28),black,.02)
   for i in range(3):piece((s*.57,.295,1.86+i*.06),(.14,.02,.019),gold,0)
   plate([(s*.56,.12,1.99),(s*1.28,-.56,1.8),(s*1.24,-.75,1.8),(s*.53,-.44,1.99)],.115,paint)
   plate([(s*.644,-.022,1.982),(s*1.222,-.554,1.837),(s*1.208,-.681,1.838),(s*.643,-.427,1.982)],.041,armor)
   plate([(s*.671,-.136,1.995),(s*1.137,-.553,1.88),(s*1.096,-.577,1.89),(s*.671,-.302,1.995)],.028,steel)
   grille(s*.582,-.13,2.141,.179,.338)
   # Raked vertical stabilizers with inset ceramic leading edges.
   loft([[(s*(x+dx),y,z) for x,y,z in [
    (.318,-.27,2.017),(.628,-1.02,2.621),(.668,-1.145,2.598),(.408,-.739,2.059)]]
    for dx in [-s*.046,s*.046]],paint)
   beam((s*.399,-.449,2.144),(s*.614,-.997,2.587),.063,.063,armor,.008)
   beam((s*.36,-.45,2.03),(s*.47,-.74,2.25),.135,.19,steel,.017)
   shell([(.191,.118,1.23,1.434,.037),(.666,.127,1.207,1.462,.047),
          (.841,.081,1.248,1.438,.031)],steel,s*.38)
   shaft(s*.38,0,1.346,[(.793,.125),(.865,.116)],black,10,True,(False,True))
   cover((s*.51,.46,1.329),(0,s*.282,0),(0,0,.146),steel)
   for z in [1.3,1.4]:
    shaft(s*.38,0,z,[(1.456,.035),(1.466,.035)],black,10,True,(False,True))
    for y in [.814,1.235]:
     shaft(s*.38,0,z,[(y,.047),(y+.041,.047)],chrome,10,True)
    beam((s*.38,.75,z),(s*.38,1.45,z),.08,.08,black,.006,True)
    beam((s*.38,1.3,z),(s*.38,1.46,z),.108,.108,steel,.006,True)
   beam((s*.38,-.65,1.49),(s*.38,-1.,1.49),.29,.29,steel,.02,True)
   shaft(s*.38,0,1.49,[(-1.03,.111),(-.998,.111)],black,12,True,(True,False))
   shaft(s*.38,0,1.49,[(-1.034,.074),(-1.027,.074)],light,12,True,(True,False))
   shaft(s*.38,0,1.49,[(-.977,.151),(-.945,.151)],chrome,12,True)
   piece((s*.57,-.603,1.939),(.199,.031,.204),steel,.012)
   for j in range(4):piece((s*.57,-.622,1.88+j*.039),(.154,.012,.022),black,0)
  else:
   # Artillery outriggers, breech housings and parallel upper/lower rails.
   shaft(0,-.07,1.826,[(s*.455,.323),(s*1.054,.323)],black,12)
   shaft(0,-.07,1.826,[(s*.741,.336),(s*.81,.336)],chrome,12)
   shell([(-.524,.181,1.792,2.046,.068),(-.268,.31,1.61,2.197,.113),
          (.212,.26,1.651,2.149,.107),(.397,.194,1.754,2.065,.069)],paint,s*1.055)
   cover((s*1.056,-.525,1.921),(.32,0,0),(0,0,.225),steel)
   for j in range(4):marking((s*1.056,-.55,1.86+j*.037),(.191,0,0),(0,0,.022),black)
   strut((s*1.163,-.054,1.994),(s*1.528,-.031,1.533),.283,.642,paint)
   cover((s*1.462,-.034,1.863),(s*.281,0,-.395),(0,s*.476,0),paint)
   for a in [-1,1]:
    marking((s*(1.497+a*.095),-.034,1.877-a*.132),(s*.021,0,-.028),(0,s*.265,0),steel)
   cover((s*1.072,-.029,2.176),(.322,0,0),(0,.401,-.04),steel)
   for j in range(5):marking((s*1.072,-.15+j*.059,2.214-j*.0059),(.196,0,0),(0,.031,-.0031),black)
   x=s*.63
   piece((x,-.25,2.14),(.39,.52,.65),steel,.07)
   piece((x,-.43,2.42),(.46,1.25,.5),black,.075)
   shell([(-.866,.186,2.349,2.647,.048),(-.633,.264,2.318,2.765,.072),
          (-.091,.251,2.354,2.765,.061),(.229,.181,2.393,2.652,.043)],armor,x)
   cover((x+s*.261,-.379,2.557),(-s*.012,s*.483,0),(0,0,.243),armor)
   cover((x,-.746,2.712),(.282,0,0),(0,.202,.102),steel)
   cover((x,.072,2.713),(.307,0,0),(0,.307,-.108),armor)
   piece((x,-.35,2.76),(.36,.51,.05),paint,.01)
   grille(x,-.405,2.79,.262,.31)
   for dy in [-.83,.086]:
    piece((x,dy,2.69),(.39,.136,.118),steel,.023)
   shaft(x,-.23,2.344,[(s*.20,.164),(s*.272,.135)],steel,12,caps=(s<0,s>0))
   shaft(x,-.23,2.344,[(s*.272,.10),(s*.29,.095)],black,12,caps=(s<0,s>0))
   piece((x,.889,2.627),(.183,1.402,.034),armor,0)
   marking((x,.918,2.646),(.044,0,0),(0,.855,0),steel)
   for j in range(7):
    shaft(x,0,2.44,[(.469+j*.048,.097),(.495+j*.048,.097)],chrome,10,True)
   for dy in [.232,.414,1.41]:
    piece((x,dy,2.438),(.257,.074,.43),steel,.013)
   for dx in [-.083,.083]:
    piece((x+dx,1.724,2.655),(.048,.24,.015),black,0)
   for z in [2.35,2.51]:
    piece((x,2.014,z),(.159,.012,.03),chrome,0)
   piece((s*1.05,.399,1.909),(.303,.049,.293),steel,.04)
   piece((s*1.05,.429,1.915),(.252,.022,.207),paint,.02)
   warning(s*1.05,.445,1.874,.195)
   piece((x,-1.07,2.44),(.32,.05,.27),steel,.025)
   for j in range(3):piece((x,-1.11,2.36+j*.08),(.23,.024,.042),black,0)
   for z in [2.32,2.56]:
    piece((x,.88,z),(.205,1.68,.115),steel,.018)
   piece((x,.91,2.44),(.115,1.57,.11),black,.012)
   piece((x,.97,2.45),(.135,.722,.024),gold,0)
   shell([(1.435,.124,2.239,2.589,.033),(1.561,.191,2.194,2.664,.055),
          (1.865,.176,2.226,2.658,.044),(1.973,.155,2.257,2.609,.035)],armor,x)
   cover((x,1.71,2.664),(.219,0,0),(0,.254,0),armor)
   piece((x,1.97,2.43),(.25,.08,.32),black,.03)
   for j in range(3):piece((x+s*.18,1.58+j*.115,2.42),(.03,.06,.16),black,0)
 join('body')

def legs(scout):
 for s in [-1,1]:
  x=s*(.54 if scout else .7)
  t=.29 if scout else .42
  hip=(x,-.14,1.28);knee=(x,.3,.87);hock=(x,-.23,.57);ankle=(x,.12,.16)
  undercarriage(x,t,s,hip,knee,hock,ankle)

def variant(kind):
 scout=kind=='vanguard'
 chassis(scout)
 legs(scout)
import sys
kind = sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'walker'
if kind == 'walker':
 # Terra's strider.jpg: shoulder drums, elevated rotary guns and folding legs.
 # Sloping brow, deep sight recess and tapered chin.
 piece((0,-.04,1.3),(.52,.47,.44),steel,.08)
 piece((0,.03,1.14),(.43,.44,.32),armor,.06)
 piece((0,.26,1.15),(.24,.03,.15),black,0)
 shell([(-.59,.44,1.56,2.27,.1),(.24,.428,1.54,2.25,.1),
        (.72,.263,1.63,2.03,.055)],black)
 shell([(-.43,.43,2.07,2.39,.08),(.15,.48,2.01,2.37,.1),
        (.59,.36,1.99,2.16,.065),(.79,.24,1.98,2.07,.035)],armor)
 shell([(-.42,.21,2.34,2.415,.03),(.15,.24,2.31,2.395,.03),
        (.59,.16,2.13,2.18,.02)],paint)
 shell([(-.32,.44,1.55,1.99,.08),(.32,.47,1.5,2.015,.08),
        (.66,.34,1.54,1.88,.06),(.765,.235,1.59,1.865,.045)],armor)
 piece((0,.732,1.93),(.48,.06,.066),light,.014)
 piece((0,.754,1.56),(.34,.07,.082),steel,.018)
 shell([(.165,.187,2.332,2.4,.021),(.533,.146,2.177,2.226,.013),(.712,.119,2.084,2.129,.01)],armor)
 hatch(0,-.617,2.242,.246,.293,paint)
 piece((0,-.681,2.004),(.261,.182,.422),paint,.043)
 piece((0,-.78,1.994),(.182,.026,.239),steel,.012)
 for i in range(5):piece((0,-.796,1.91+i*.041),(.144,.018,.021),black,0)
 cover((0,.769,1.733),(-.354,0,0),(0,0,.211),armor)
 cover((0,.363,2.311),(.296,0,0),(0,.378,-.179),armor)
 cover((0,.647,2.17),(.393,0,0),(0,.202,-.107),armor)
 for s in [-1,1]:
  cover((s*.329,-.065,2.387),(.152,0,0),(0,.361,-.013),armor)
  cover((s*.26,.363,2.275),(.145,0,0),(0,.345,-.164),armor)
  cover((s*.333,-.785,2.057),(.292,0,0),(0,0,.448),steel)
 for i in range(4):piece((0,.279,1.096+i*.031),(.162,.013,.015),steel,0)
 piece((0,-.17,2.42),(.285,.32,.024),black,0)
 for i in range(4):piece((0,-.28+.073*i,2.436),(.239,.028,.012),steel,0)
 for s in [-1,1]:
  x=s*.84
  # Lower intake under each cheek, layered cheek access covers.
  piece((s*.289,.64,1.668),(.129,.131,.183),steel,.024,.15)
  warning(s*.289,.712,1.666,.115)
  beam((s*.463,.286,1.823),(s*.366,.586,1.758),.056,.257,steel,.012)
  beam((s*.473,.286,1.823),(s*.376,.586,1.758),.061,.212,armor,.011)
  for yy,zz,xx in [(.336,1.88,.495),(.538,1.712,.431)]:
   shaft(0,yy,zz,[(s*xx,.015),(s*(xx+.012),.015)],black,6,caps=(s<0,s>0))
  shaft(s*.26,0,1.717,[(-.946,.109),(-.886,.142),(-.656,.142)],steel,12,True,(True,False))
  shaft(s*.26,0,1.717,[(-.952,.084),(-.945,.084)],black,12,True,(True,False))
  shaft(s*.26,0,1.717,[(-.889,.145),(-.856,.145)],chrome,12,True)
  # Rear power packs and louvred exhausts.
  piece((s*.33,-.52,2.01),(.37,.49,.82),paint,.085)
  cover((s*.517,-.504,2.076),(0,s*.295,0),(0,0,.439),paint)
  piece((s*.33,-.808,2.06),(.196,.021,.327),black,0)
  piece((s*.33,-.53,2.425),(.19,.24,.02),black,0)
  for i in range(4):
   piece((s*.33,-.824,1.94+i*.08),(.2,.022,.026),gold,0)
   piece((s*.33,-.62+i*.06,2.44),(.16,.022,.012),steel,0)
  piece((s*.412,.274,2.16),(.144,.105,.16),steel,.019,.45)
  piece((s*.412,.33,2.19),(.084,.02,.063),gold,0,.45)
  shaft(0,0,1.99,[(s*.405,.31),(s*.66,.31)],black,caps=(s>0,s<0))
  shaft(0,0,1.99,[(s*.53,.33),(s*.58,.33)],steel)
  shaft(0,0,1.99,[(s*.60,.34),(s*.65,.394),(s*1.01,.394),(s*1.06,.35)],paint,16,caps=(True,True))
  shaft(0,0,1.99,[(s*1.056,.327),(s*1.079,.327)],steel,16,caps=(s<0,s>0))
  shaft(0,0,1.99,[(s*1.078,.299),(s*1.088,.299)],paint,16,caps=(s<0,s>0))
  for offset in [-.072,.072]:
   # Diagonal white unit markings on the drum covers.
   loft([[(u,y,y+1.99+d) for y,d in [
    (-.188-offset/2,offset-.042),(.188-offset/2,offset-.042),(.188-offset/2,offset+.042),(-.188-offset/2,offset+.042)]]
    for u in sorted([s*1.088,s*1.093])],armor)
  # Armoured drum bands and clamps, aligned to the sixteen shell facets.
  for d in [.689,.969]:
   shaft(0,0,1.99,[(s*d,.397),(s*(d+.018),.397)],black,16)
  for i in range(8):
   a=i*math.tau/8
   y,z=.386*math.cos(a),1.99+.386*math.sin(a)
   piece((s*.983,y,z),(.117,.034,.078),steel,.006,a)
   shaft(0,y*.696,1.99+(z-1.99)*.696,[(s*1.087,.018),(s*1.099,.018)],black,6,caps=(s<0,s>0))
  for j in [-2,0,2]:
   a=j*math.tau/16
   for sign in [-1,1]:
    # Follow each facet around the front and rear of the drum.
    u=Vector((1,0,0))
    v=Vector((0,-math.sin(a),math.cos(a)))
    center=Vector((x,sign*.388*math.cos(a),1.99+sign*.388*math.sin(a)))
    marking(center,-sign*.085*u,.14*v-s*.151*u,armor)
  # Gun carriage, barrel cluster and muzzle collar.
  piece((x,-.04,2.405),(.24,.4,.105),black,0)
  for dy in [.204,.237]:
   shaft(x,0,2.51,[(dy,.126),(dy+.019,.126)],chrome,12,True)
  piece((x,-.055,2.51),(.244,.485,.214),steel,.038)
  piece((x,-.081,2.617),(.192,.32,.036),armor,.008)
  grille(x,-.117,2.634,.153,.189,4)
  cover((x+s*.124,-.064,2.509),(0,s*.34,0),(0,0,.155),steel)
  piece((x,-.316,2.51),(.173,.061,.147),black,.012)
  for i in range(3):piece((x,-.353,2.472+.039*i),(.128,.018,.015),chrome,0)
  shaft(x,0,2.51,[(.16,.126),(.25,.126)],black,10,True,(True,True))
  for i in range(6):
   a=math.tau*i/6
   shaft(x+.069*math.cos(a),0,2.51+.069*math.sin(a),[(.24,.032),(.792,.032)],steel,6,True,(False,True))
   shaft(x+.069*math.cos(a),0,2.51+.069*math.sin(a),[(.791,.022),(.797,.022)],black,6,True,(False,True))
  for y in [.44,.716]:
   shaft(x,0,2.51,[(y+.02,.115),(y+.042,.115)],chrome,12,True)
   shaft(x,0,2.51,[(y,.111),(y+.055,.111)],black,10,True,(True,True))
 join('body')
 for s in [-1,1]:
  x=s*.435
  hip=(x,-.085,1.19);knee=(x,.245,.885);hock=(x,-.21,.592);ankle=(x,.012,.146)
  undercarriage(x,.32,s,hip,knee,hock,ankle)
 # Bake the shared scale so the raised guns clear the portrait crop.
 for obj in b.context.scene.objects:
  for vertex in obj.data.vertices: vertex.co *= .946
else:
 if kind not in ('vanguard','siege'): raise ValueError(kind)
 variant(kind)
parts=list(b.context.scene.objects)
assert {o.name for o in parts} == {'body','left','right'} and len(parts)==3
assert all(o.matrix_world.is_identity for o in parts)
triangles=sum(len(f.vertices)-2 for o in parts for f in o.data.polygons)
print(kind,triangles,"triangles")
assert triangles<=10000

# Bake short-range occlusion into vertex colors without UVs, texture
# samplers or additional draw calls on the mobile renderer.
from mathutils.bvhtree import BVHTree
def shade(mesh):
 tree=BVHTree.FromPolygons([v.co for v in mesh.vertices],[p.vertices[:] for p in mesh.polygons])
 colors=mesh.color_attributes.new(name='Wear', type='BYTE_COLOR', domain='POINT')
 rays=[Vector((math.cos(i*2.4),math.sin(i*2.4),.27+(i%4)*.36)).normalized() for i in range(12)]
 for v,col in zip(mesh.vertices,colors.data):
  n=v.normal
  rot=n.to_track_quat('Z','Y')
  start=v.co+n*.006
  hits=sum(tree.ray_cast(start,rot@ray,.21)[0] is not None for ray in rays)
  tint=1-hits*.053
  col.color=(tint,tint,tint,1)
for o in parts:shade(o.data)
b.ops.export_scene.gltf(filepath=out+'/'+kind+'.glb',export_format='GLB',export_texcoords=False,export_vertex_color='ACTIVE')
# Close-up paint wear and brushed metal are portrait-only. Keep the runtime
# materials simple so PlayCanvas can recolor both teams.
for mat in [armor,paint,steel,chrome,black]:
 nodes=mat.node_tree.nodes
 connect=mat.node_tree.links.new
 bsdf=nodes.get("Principled BSDF")
 noise=nodes.new("ShaderNodeTexNoise")
 noise.inputs['Scale'].default_value=73
 noise.inputs['Detail'].default_value=3.5
 noise.inputs['Roughness'].default_value=.74
 coord=nodes.new("ShaderNodeTexCoord")
 scale=nodes.new("ShaderNodeVectorMath")
 scale.operation="MULTIPLY"
 scale.inputs[1].default_value=(1,1,1) if mat in [armor,paint] else (2.6,.21,2.6)
 connect(coord.outputs['Object'],scale.inputs[0])
 connect(scale.outputs[0],noise.inputs['Vector'])
 ramp=nodes.new("ShaderNodeValToRGB")
 for step,k,f in zip(ramp.color_ramp.elements,[.31,.59],[.52,1.045]):
  step.position=k
  step.color=tuple(c*f for c in mat.diffuse_color[:3])+(1,)
 connect(noise.outputs[0],ramp.inputs[0])
 connect(ramp.outputs[0],bsdf.inputs['Base Color'])
 bump=nodes.new("ShaderNodeBump")
 bump.inputs["Strength"].default_value=.14
 bump.inputs["Distance"].default_value=.003
 connect(noise.outputs[0],bump.inputs["Height"])
 bevel=nodes.new("ShaderNodeBevel")
 bevel.inputs["Radius"].default_value=.004
 bevel.samples=3
 connect(bump.outputs[0],bevel.inputs['Normal'])
 connect(bevel.outputs[0],bsdf.inputs['Normal'])
scene=b.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=32;scene.render.film_transparent=True
scene.render.resolution_x=scene.render.resolution_y=480;scene.render.resolution_percentage=100
def aim(o):o.rotation_euler=(Vector((0,0,1.395 if kind=="vanguard" else 1.28))-o.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add(location=(4,7,3.55));scene.camera=b.context.object;aim(scene.camera)
scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=3.67 if kind == 'siege' else 3.49 if kind=='vanguard' else 3.05
for pos,c,p in [((2,4,6),(1,.92,.81),590),((2,-4,4),(.68,.8,1),700),((-4,1,2),(.74,.85,1),240)]:
 b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;aim(o);o.data.energy=p;o.data.color=c;o.data.size=3
scene.view_settings.look='AgX - Medium High Contrast'
scene.render.filepath=out+('/portrait.png' if kind == 'walker' else '/'+kind+'.png');b.ops.render.render(write_still=True)
