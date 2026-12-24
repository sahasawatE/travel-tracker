"""Concept C: pop-up book. Cut paper sheets standing on a book, one-point perspective."""
from lib import *
import random
FT='IBM Plex Sans Thai Looped'
BTN='#cf3a22' # tomato darkened so white text reaches 4.5:1
DESK,PAPER,TOM,MUS,SKY,LEAF,INK='#1d5a4c','#fbfcf9','#e4472e','#f4b62c','#4f8fd0','#4f9a5b','#20283a'
PINK,PINE,GRAY='#f29bb0','#2c7350','#4c566b'
GROUPS=[('แก๊งเพื่อน',8,TOM),('ครอบครัว',6,MUS),('ส่วนตัว',4,SKY)]
def T(x,y,s,size=16,fill=INK,w=400,anchor='start',**k): return text(x,y,s,size,fill,FT,w,anchor,**k)

# ---------- path data helpers
def pl(p): return 'M'+'L'.join(f'{f(x)} {f(y)}' for x,y in p)+'Z'
def circ(x,y,r,ry=None):
    ry=ry or r; return f'M{f(x-r)} {f(y)}A{f(r)} {f(ry)} 0 1 1 {f(x+r)} {f(y)}A{f(r)} {f(ry)} 0 1 1 {f(x-r)} {f(y)}Z'
def rr(x,y,w,h,r=4):
    return f'M{f(x+r)} {f(y)}H{f(x+w-r)}Q{f(x+w)} {f(y)} {f(x+w)} {f(y+r)}V{f(y+h-r)}Q{f(x+w)} {f(y+h)} {f(x+w-r)} {f(y+h)}H{f(x+r)}Q{f(x)} {f(y+h)} {f(x)} {f(y+h-r)}V{f(y+r)}Q{f(x)} {f(y)} {f(x+r)} {f(y)}Z'
def limb(x1,y1,x2,y2,w):
    L=math.hypot(x2-x1,y2-y1); nx,ny=-(y2-y1)/L*w/2,(x2-x1)/L*w/2; r=w/2
    return f'M{f(x1+nx)} {f(y1+ny)}L{f(x2+nx)} {f(y2+ny)}A{f(r)} {f(r)} 0 0 0 {f(x2-nx)} {f(y2-ny)}L{f(x1-nx)} {f(y1-ny)}A{f(r)} {f(r)} 0 0 0 {f(x1+nx)} {f(y1+ny)}Z'
def curve(p):
    """Catmull-Rom through points, without the leading M."""
    o=''
    for i in range(len(p)-1):
        a,b,c,d=p[max(i-1,0)],p[i],p[i+1],p[min(i+2,len(p)-1)]
        o+=f'C{f(b[0]+(c[0]-a[0])/6)} {f(b[1]+(c[1]-a[1])/6)} {f(c[0]-(d[0]-b[0])/6)} {f(c[1]-(d[1]-b[1])/6)} {f(c[0])} {f(c[1])}'
    return o
def hill(p): return f'M{f(p[0][0])} 0L{f(p[0][0])} {f(p[0][1])}'+curve(p)+f'L{f(p[-1][0])} 0Z'
def scallop(x0,x1,h,seed,r=(20,38)):
    """Cloud strip standing on y=0."""
    R=random.Random(seed); x=x0; pts=[x0]
    while x<x1-r[0]*1.2: x=min(x1,x+R.uniform(*r)*1.5); pts.append(x)
    pts[-1]=x1; n=len(pts)-1; ys=[-h*(.35+.65*math.sin(math.pi*i/n)**.7*R.uniform(.7,1)) for i in range(n+1)]
    o=f'M{f(x0)} 0V{f(ys[0])}'
    for i in range(n):
        q=math.hypot(pts[i+1]-pts[i],ys[i+1]-ys[i])*.54; o+=f'A{f(q)} {f(q)} 0 0 1 {f(pts[i+1])} {f(ys[i+1])}'
    return o+'V0Z'
def cloudd(x,y,s=1): return f'M{f(x-34*s)} {f(y)}A{f(13*s)} {f(13*s)} 0 0 1 {f(x-24*s)} {f(y-19*s)}A{f(18*s)} {f(18*s)} 0 0 1 {f(x+8*s)} {f(y-25*s)}A{f(14*s)} {f(14*s)} 0 0 1 {f(x+28*s)} {f(y-14*s)}A{f(9*s)} {f(9*s)} 0 0 1 {f(x+36*s)} {f(y)}Z'

def cut(shapes,sh=1,edge=2.2,tone=.6):
    """One sheet of cut paper: layered offset shadow, lighter thickness edge, flat faces. shapes=[(d,fill)]"""
    sil=''.join(path(d,INK) for d,_ in shapes); o=''
    if sh: o+=g(sil,x=9*sh,y=11*sh,op=.09)+g(sil,x=4*sh,y=5*sh,op=.17)
    if edge: o+=g(*[path(d,light(c,tone),light(c,tone),edge) for d,c in shapes],x=-edge*.35,y=-edge*.45)
    return o+''.join(path(d,c) for d,c in shapes)

# ---------- cut-paper things, foot at (x,y)
def pine2(x,h,c,y=0):
    w=h*.36; tip=y-h; L=[]; D=[]
    for i,(a,b,k) in enumerate(((.42,.10,1),(.70,.34,.78),(1,.60,.52))):
        L.append((pl([(x-w*k,y-h*b),(x+w*k,y-h*b),(x,y-h*a-h*(.0 if i==2 else .1))]),c))
        D.append(path(pl([(x,y-h*b),(x+w*k,y-h*b),(x,y-h*a-h*(.0 if i==2 else .1))]),dark(c,.16)))
    out=cut([(pl([(x-h*.035,y),(x+h*.035,y),(x+h*.035,y-h*.14),(x-h*.035,y-h*.14)]),'#7b5138')],0,0)
    for a,b in zip(L,D): out+=cut([a],.35,1.4,.4)+b
    return out
def sakura(x,s=1,y=0,c=PINK):
    tr='#6b4a48'; o=cut([(limb(x,y,x-2*s,y-46*s,6*s),tr),(limb(x-1*s,y-28*s,x-20*s,y-52*s,4*s),tr),(limb(x-1*s,y-32*s,x+18*s,y-56*s,4*s),tr)],.4,1.2)
    o+=cut([(circ(x-22*s,y-60*s,18*s,15*s),dark(c,.1,'#c23a62')),(circ(x+21*s,y-62*s,18*s,15*s),dark(c,.1,'#c23a62'))],.4,1.6)
    o+=cut([(circ(x-2*s,y-76*s,24*s,19*s),c)],.4,1.6)
    for a,b in ((-26,-62),(-12,-82),(4,-70),(14,-84),(24,-60),(-4,-92),(-16,-68),(30,-68)): o+=ell(x+a*s,y+b*s,2.2*s,None,light(c,.7))
    return o
def chedi2(x,y,s=1):
    c=MUS; q=lambda p:[(x+a*s,y+b*s) for a,b in p]
    R=[(0,-150),(2.5,-128),(4,-104),(9,-96),(7,-90),(12,-84),(15,-66),(22,-52),(27,-46),(24,-40),(31,-34),(31,-26),(38,-24),(38,-14),(46,-12),(46,0)]
    full=pl(q([(-a,b) for a,b in R[::-1]]+R[1:])); half=pl(q([(0,0)]+R)[::1])
    o=''
    for k in (-1,1): # gilded parasols of Doi Suthep
        o+=cut([(limb(x+k*54*s,y,x+k*54*s,y-58*s,2.6*s),'#c98d14'),(pl(q([(k*54-15,-52),(k*54+15,-52),(k*54,-72)])),MUS),(pl(q([(k*54-10,-64),(k*54+10,-64),(k*54,-80)])),light(MUS,.25))],.35,1.4)
    o+=cut([(full,c)],.6,2.4,.7)+path(half,dark(c,.17,'#a8430a'))
    for b,w in ((-24,34),(-40,24),(-84,12),(-12,42),(-96,8)): o+=path(f'M{f(x-w*s)} {f(y+b*s)}H{f(x+w*s)}',stroke='#fff3cf',sw=1.6*s,op=.9)
    return o
def viharn(x,y,s=1,roof=TOM):
    """Lanna hall seen from the gable end: roof steps down to both sides, gilded pediment."""
    q=lambda p:pl([(x+a*s,y+b*s) for a,b in p]); X=lambda a:f(x+a*s); Y=lambda b:f(y+b*s)
    gb=lambda w,b,ap:f'M{X(-w)} {Y(b)}Q{X(-w*.42)} {Y(b+(ap-b)*.36)} {X(0)} {Y(ap)}Q{X(w*.42)} {Y(b+(ap-b)*.36)} {X(w)} {Y(b)}L{X(w*.84)} {Y(b+3)}H{X(-w*.84)}Z'
    o=cut([(q([(-42,0),(42,0),(42,-24),(-42,-24)]),PAPER)],.4,1.4)
    for a in (-38,-27,-16,16,27,38): o+=path(q([(a-2.4,0),(a+2.4,0),(a+2.4,-26),(a-2.4,-26)]),MUS)
    o+=path(q([(-9,0),(9,0),(9,-20),(0,-29),(-9,-20)]),'#8c2d22')
    for w,b,t in ((58,-16,-72),(45,-26,-84),(32,-37,-98)):
        o+=cut([(gb(w,b,t),roof)],.35,2,.75)
        for k in (-1,1): o+=path(f'M{X(k*w)} {Y(b)}q{f(k*4*s)} {f(-2*s)} {f(k*4*s)} {f(-8*s)}',stroke=MUS,sw=2*s)
    o+=path(gb(20,-38,-82),MUS)+path(q([(0,-74),(11,-40),(-11,-40)]),'#fff3cf')+path(q([(0,-62),(5,-42),(-5,-42)]),roof)
    return o+path(f'M{X(0)} {Y(-97)}q{f(3*s)} {f(-6*s)} 0 {f(-13*s)}',stroke=MUS,sw=2.2*s)
def person(x,jk,hair,skin='#f2c19a',hat=None,scarf=MUS,arms='down',s=1,y=0,long=False,pants='#2f3a55'):
    q=lambda d:d; X=lambda a:x+a*s; Y=lambda b:y+b*s
    A={'down':((-11,-46,-16,-26),(11,-46,16,-26)),'up':((-10,-47,-22,-70),(10,-47,22,-70)),'wave':((-11,-46,-16,-26),(10,-47,23,-68)),'mug':((-11,-45,-3,-32),(11,-45,4,-32))}[arms]
    hands=[(circ(X(a[2]),Y(a[3]),4*s),skin) for a in A]; AR=[(limb(X(a[0]),Y(a[1]),X(a[2]),Y(a[3]),7.4*s),dark(jk,.1)) for a in A]
    body=(f'M{f(X(-9))} {f(Y(-50))}Q{f(X(0))} {f(Y(-54))} {f(X(9))} {f(Y(-50))}L{f(X(14))} {f(Y(-20))}Q{f(X(0))} {f(Y(-17))} {f(X(-14))} {f(Y(-20))}Z',jk)
    sh=[(limb(X(-5),Y(-22),X(-5.5),Y(-4),7*s),pants),(limb(X(5),Y(-22),X(5.5),Y(-4),7*s),pants),(rr(X(-11.5),Y(-5),10*s,5*s,2*s),'#7b4a35'),(rr(X(1.5),Y(-5),10*s,5*s,2*s),'#7b4a35')]
    if long: sh.append((rr(X(-12.5),Y(-72),25*s,32*s,9*s),hair))
    up=arms!='mug'; sh+= (hands+AR if up else [])+[body]
    head=[(circ(X(0),Y(-63),11.5*s,12*s),skin)]
    hd=f'M{f(X(-12.3))} {f(Y(-61))}C{f(X(-14))} {f(Y(-82))} {f(X(14))} {f(Y(-82))} {f(X(12.3))} {f(Y(-61))}Q{f(X(8))} {f(Y(-70))} {f(X(-1))} {f(Y(-70.5))}Q{f(X(-9))} {f(Y(-70))} {f(X(-12.3))} {f(Y(-61))}Z'
    head.append((hd,hair))
    if hat: head+=[(f'M{f(X(-12.5))} {f(Y(-68))}C{f(X(-12))} {f(Y(-86))} {f(X(12))} {f(Y(-86))} {f(X(12.5))} {f(Y(-68))}Z',hat),(rr(X(-13.5),Y(-71),27*s,5.5*s,2.5*s),light(hat,.35)),(circ(X(0),Y(-84),4*s),light(hat,.6))]
    o=cut(sh+head,.45,3,.95)
    o+=path(f'M{f(X(0))} {f(Y(-50))}V{f(Y(-20))}',stroke=dark(jk,.25),sw=1.2*s)
    o+=path(rr(X(-9.5),Y(-54.5),19*s,6.5*s,3*s),scarf)+path(rr(X(3),Y(-52),6*s,14*s,2*s),dark(scarf,.1))
    if arms=='mug': o+=''.join(path(d,c) for d,c in AR+hands)+path(rr(X(-4.5),Y(-38),9*s,9*s,2*s),PAPER)+path(f'M{f(X(-1))} {f(Y(-41))}q{f(-2*s)} {f(-4*s)} 0 {f(-7*s)}',stroke='#ffffff',sw=1.6*s,op=.8)
    return o+ell(X(-4),Y(-62),1.5*s,2*s,INK)+ell(X(4),Y(-62),1.5*s,2*s,INK)+ell(X(-7),Y(-58),2.2*s,1.5*s,TOM,.4)+ell(X(7),Y(-58),2.2*s,1.5*s,TOM,.4)+path(f'M{f(X(-2.8))} {f(Y(-57.5))}Q{f(X(0))} {f(Y(-54.5))} {f(X(2.8))} {f(Y(-57.5))}',stroke='#a8513e',sw=1.4*s)
FR=[(MUS,'#3a2a2a','#f2c19a',SKY,TOM,'wave',False),(SKY,'#5a3422','#ffd3ae',None,MUS,'mug',True),(TOM,'#20202c','#d99a6c',MUS,PAPER,'up',False),('#8a6fc0','#2a2230','#f2c19a',PINK,PINK,'wave',True)]
def friend(i,x,s=1,y=0): j,h,k,hat,sc,a,l=FR[i]; return person(x,j,h,k,hat,sc,a,s,y,l)
def dog(x,s=1,y=0):
    X=lambda a:x+a*s; Y=lambda b:y+b*s; c='#d58f4c'
    return cut([(limb(X(-9),Y(-3),X(-9),Y(-12),5*s),c),(limb(X(8),Y(-3),X(8),Y(-12),5*s),c),(rr(X(-13),Y(-23),25*s,14*s,6*s),c),(limb(X(-12),Y(-20),X(-19),Y(-30),4.5*s),c),(circ(X(13),Y(-27),9*s,8.5*s),c),(pl([(X(6),Y(-32)),(X(8),Y(-43)),(X(14),Y(-34))]),dark(c,.25)),(pl([(X(14),Y(-34)),(X(20),Y(-42)),(X(21),Y(-30))]),dark(c,.25))],.4,2.6,.95)+ell(X(18),Y(-24),4.6*s,3.6*s,'#fff1de')+ell(X(21),Y(-25.5),1.7*s,None,INK)+ell(X(13),Y(-29),1.4*s,None,INK)+path(f'M{f(X(3))} {f(Y(-20))}L{f(X(8))} {f(Y(-17))}',stroke=TOM,sw=3*s)
def tent2(x,s=1,y=0,c=TOM):
    q=lambda p:pl([(x+a*s,y+b*s) for a,b in p])
    return cut([(q([(-44,0),(44,0),(6,-60),(-6,-60)]),c)],.6,2.6)+path(q([(6,-60),(44,0),(14,0)]),dark(c,.18))+path(q([(0,-54),(-15,0),(15,0)]),'#7e2317')+path(q([(0,-54),(-15,0),(-22,0)]),light(c,.45))+path(q([(0,-54),(15,0),(22,0)]),light(c,.3))+path(f'M{f(x-6*s)} {f(y-60*s)}L{f(x-50*s)} {f(y-4*s)}M{f(x+6*s)} {f(y-60*s)}L{f(x+50*s)} {f(y-4*s)}',stroke='#fff',sw=1.2*s,dash=f'{4*s} {4*s}',op=.8)
def stall(x,s=1,y=0,a=TOM,seller=0):
    q=lambda p:pl([(x+m*s,y+n*s) for m,n in p]); o=cut([(q([(-37,0),(-33,0),(-33,-74),(-37,-74)]),'#8a5a3c'),(q([(33,0),(37,0),(37,-74),(33,-74)]),'#8a5a3c')],.4,1.2)
    o+=path(q([(-33,-26),(33,-26),(33,-60),(-33,-60)]),'#ffe3a3')
    o+=person(x-4*s,LEAF if not seller else SKY,'#2a2230',arms='down',s=.78*s,y=y-6*s)
    o+=cut([(q([(-40,0),(40,0),(40,-28),(-40,-28)]),'#b9784a')],.4,1.6)+path(q([(-40,-28),(40,-28),(40,-22),(-40,-22)]),'#d79a68')
    for i,cc in enumerate((TOM,MUS,LEAF,PINK,MUS,TOM)): o+=ell(x+(-30+i*12)*s,y-32*s,5.5*s,4.6*s,cc)
    n=6; w=96/n
    o+=cut([(q([(-40,-86),(40,-86),(48,-62),(-48,-62)]),PAPER)],.5,1.6)
    for i in range(n):
        c=a if i%2==0 else PAPER; t0,t1=-40+80/n*i,-40+80/n*(i+1); b0,b1=-48+w*i,-48+w*(i+1)
        o+=path(q([(t0,-86),(t1,-86),(b1,-62),(b0,-62)]),c)+path(f'M{f(x+b0*s)} {f(y-62*s)}A{f(w/2*s)} {f(w/2*s)} 0 0 0 {f(x+b1*s)} {f(y-62*s)}Z',dark(c,.1))
    return o
def lantern(x,y,s=1,c=MUS): return path(f'M{f(x)} {f(y-14*s)}V{f(y-8*s)}',stroke='#fff',sw=1.2*s)+cut([(rr(x-7*s,y-9*s,14*s,17*s,6*s),c)],.3,1.4)+path(f'M{f(x)} {f(y-9*s)}V{f(y+8*s)}',stroke=dark(c,.25),sw=1*s)+path(f'M{f(x)} {f(y+8*s)}v{f(6*s)}',stroke=TOM,sw=2*s)
def flower(x,y,h,c,s=1):
    o=path(f'M{f(x)} {f(y)}Q{f(x-3)} {f(y-h/2)} {f(x)} {f(y-h)}',stroke='#5fae6a',sw=2.4*s)+path(circ(x+5*s,y-h*.42,5*s,2.2*s),'#5fae6a')
    return o+cut([(circ(x+7*s*math.cos(i*1.2566-1.57),y-h+7*s*math.sin(i*1.2566-1.57),5*s),c) for i in range(5)],.3,1.6,.6)+ell(x,y-h,3.6*s,None,MUS if c!=MUS else TOM)
def grass(x,y,s,c,seed):
    R=random.Random(seed); d=''
    for i in range(6):
        a=(i-2.5)*7*s; b=a+(i-2.5)*R.uniform(3,7)*s; h=R.uniform(22,46)*s
        d+=f'M{f(x+a-4*s)} {f(y)}Q{f(x+a-1*s)} {f(y-h*.6)} {f(x+b)} {f(y-h)}Q{f(x+a+5*s)} {f(y-h*.5)} {f(x+a+4*s)} {f(y)}Z'
    return cut([(d,c)],.4,1.6,.35)
def plane(x,y,s=1,rot=-14,c=PAPER):
    return g(cut([(pl([(-26,2),(28,-9),(4,14)]),c),(pl([(-26,2),(28,-9),(-10,-14)]),light('#c9d9ea',.1)),(pl([(-9,5),(4,14),(-6,17)]),'#9fb4cc')],.5,1.4,.9),x=x,y=y,s=s,rot=rot,id='paper plane')
def bird(x,y,s=1,c=PAPER): return cut([(f'M{f(x-15*s)} {f(y-7*s)}Q{f(x-5*s)} {f(y-9*s)} {f(x)} {f(y)}Q{f(x+5*s)} {f(y-9*s)} {f(x+15*s)} {f(y-7*s)}Q{f(x+6*s)} {f(y-3*s)} {f(x)} {f(y+6*s)}Q{f(x-6*s)} {f(y-3*s)} {f(x-15*s)} {f(y-7*s)}Z',c)],.3,0)

# ---------- the เชียงใหม่ pop-up: sheets back to front, local units, base on y=0, x -300..300
ARCH='M-300 0V-120C-300 -262 -170 -330 0 -330S300 -262 300 -120V0Z'
FARP=[(-300,0),(-300,-84),(-255,-142),(-222,-112),(-160,-190),(-118,-140),(-84,-162),(-20,-105),(36,-150),(95,-118),(150,-170),(208,-222),(250,-158),(276,-170),(300,-128),(300,0)]
HILL=hill([(-296,-62),(-215,-122),(-130,-96),(-50,-132),(45,-176),(130,-158),(215,-98),(296,-66)])
SLIT='M-262 -132Q-190 -262 -40 -290'
def l_sky(p,px=.62):
    cx,cy=42,-168; rings=''
    for r,c in ((236,'#6ea4dc'),(182,'#97c1e8'),(134,'#fbdc8d'),(88,TOM)): rings+=ell(cx+3,cy+5,r+1,None,INK,.13)+ell(cx-1,cy-1.5,r+.6,None,light(c,.55))+ell(cx,cy,r,None,c)
    o=cut([(ARCH,SKY)],1,3,.6)+clip(p+'skyclip',path(ARCH,'#000'),rings)
    o+=path(SLIT,stroke=light(SKY,.5),sw=5)+path(SLIT,stroke='#1f4a7c',sw=2.6)
    o+=cut([(cloudd(212,-206,1),PAPER)],.7,0)+cut([(cloudd(-228,-168,.8),PAPER)],.7,0)
    o+=bird(152,-272,.7)+bird(182,-288,.5)
    t=px; X=(1-t)**2*-262+2*t*(1-t)*-190+t*t*-40; Y=(1-t)**2*-132+2*t*(1-t)*-262+t*t*-290
    return o+plane(X,Y,1.15,-28 if t<.75 else -14)
def l_far(p):
    o=cut([(pl(FARP),'#b3d0ea')],1,2.6,.75); P=FARP
    for i,b in ((2,-222),(4,-118),(6,-20),(8,95),(11,250),(13,300)): o+=path(pl([P[i],P[i+1],(P[i+1][0],0),(P[i][0]+8,0),(P[i][0]-6,P[i][1]*.55)]),'#98bcdc')
    return o
def l_mist(p,seed=3,h=74,x=((-292,-40),(-70,190),(150,296))):
    return ''.join(cut([(scallop(a,b,h*(1 if i!=1 else .72),seed+i),PAPER if i%2==0 else '#e3eef6')],.8,2,.9) for i,(a,b) in enumerate(x))
def l_hill(p):
    c='#69b074'; o=chedi2(48,-158,.92)+viharn(140,-138,.8)+pine2(196,50,PINE,-92)+pine2(-22,46,PINE,-126)+pine2(-40,36,'#3b8a5c',-118)
    o+=cut([(HILL,c)],1,2.6,.55); bands=''
    for i in range(6): # ม่อนแจ่ม terraces
        y=-112+i*19; bands+=path(f'M-300 {y+16}Q-215 {y-22-i*3} -110 {y+18}T40 {y+46}L40 0H-300Z',(['#8cc97f','#57a067'])[i%2])+path(f'M-300 {y+16}Q-215 {y-22-i*3} -110 {y+18}T40 {y+46}',stroke='#d9efc7',sw=1.4)
    for i in range(3): bands+=path(f'M70 {-70+i*24}Q180 {-150+i*30} 310 {-60+i*22}V0H70Z',['#5aa468','#7cbf78','#4f9a5b'][i])
    o+=clip(p+'hillclip',path(HILL,'#000'),bands)
    st=[(38,-168),(58,-168),(66,-120),(84,-60),(100,0),(30,0),(34,-60),(36,-120)]
    o+=cut([(pl(st),PAPER)],.6,1.6)
    for i in range(14): y=-160+i*12; k=i/13; o+=path(f'M{f(39-6*k)} {y}H{f(58+38*k)}',stroke='#c9d3da',sw=1.6)
    for a in (st[:1]+st[7:4:-1],st[1:5]): o+=path('M'+'L'.join(f'{x} {y}' for x,y in a),stroke=LEAF if 0 else '#e0a01f',sw=4)
    for x,y in ((-250,-78),(-226,-60),(-196,-80),(-168,-64),(-140,-46)): o+=path(pl([(x-8,y),(x+8,y),(x,y-12)]),TOM if x%4 else MUS)+rect(x-6,y,12,7,PAPER)
    return o
def l_forest(p):
    o=''
    for x,h,c in ((-268,150,'#256447'),(-212,118,PINE),(-150,84,'#256447'),(262,148,'#256447'),(222,112,PINE),(150,76,'#256447'),(-104,62,PINE),(112,58,PINE)): o+=pine2(x,h,c,-8)
    o+=sakura(-182,.98,-8)+sakura(190,1,-8)
    for x,h,c in ((-288,96,'#378a5e'),(-238,82,'#378a5e'),(286,92,'#378a5e'),(242,72,'#378a5e'),(-128,48,'#378a5e'),(134,46,'#378a5e')): o+=pine2(x,h,c,-6)
    return o+cut([(hill([(-298,-26),(-190,-34),(-80,-16),(20,-10),(110,-18),(210,-32),(298,-24)]),'#2f7a55')],.8,2.4,.45)
def l_people(p):
    o=tent2(-206,1.18,-8)+stall(206,1.08,-8)
    o+=path('M-262 -118Q-206 -78 -130 -112',stroke='#7b5138',sw=1.6)+''.join(path(pl([(x-7,y),(x+7,y),(x,y+13)]),c) for x,y,c in ((-244,-106,MUS),(-222,-98,TOM),(-200,-95,SKY),(-177,-97,MUS),(-154,-104,PINK)))
    # campfire
    o+=cut([(limb(-132,-8,-104,-15,6),'#7b5138'),(limb(-104,-8,-132,-15,6),'#8f6245')],.3,1.2)+cut([('M-130 -14Q-134 -34 -119 -48Q-117 -38 -109 -34Q-102 -24 -107 -14Z',TOM)],.3,1.6)+path('M-124 -14Q-127 -26 -118 -34Q-111 -24 -113 -14Z',MUS)
    for i,x in enumerate((-66,-18,32,82)): o+=friend(i,x,1.08+(.04 if i==2 else 0),-8)
    o+=dog(128,.95,-6)
    return o+cut([(hill([(-290,-12),(-180,-16),(-60,-9),(60,-12),(180,-16),(290,-10)]),LEAF)],.7,2.2,.5)
def l_front(p):
    c='#235f45'; o=''
    for x,h,cc in ((-262,64,TOM),(-236,46,MUS),(-206,56,PINK),(252,62,PINK),(226,44,TOM),(276,48,MUS),(-160,34,PAPER),(172,36,MUS)): o+=flower(x,-8,h,cc,1.15)
    for i,(x,s) in enumerate(((-280,1.25),(-244,1),(-184,.8),(-140,.6),(276,1.25),(238,1),(196,.8),(150,.6))): o+=grass(x,-4,s,c if i%2 else '#2f7a55',i)
    for x,h,cc in ((-96,22,TOM),(-78,16,MUS),(108,20,PINK),(126,15,PAPER)): o+=flower(x,-6,h,cc,.8)
    for i,(x,s) in enumerate(((-104,.42),(-60,.34),(-20,.3),(24,.34),(66,.3),(112,.42))): o+=grass(x,-4,s,'#2f7a55' if i%2 else c,20+i)
    return o+cut([(hill([(-298,-26),(-220,-22),(-130,-12),(0,-7),(130,-12),(220,-22),(298,-26)]),c)],.7,2.2,.4)
LAYERS=[('ท้องฟ้า',l_sky),('ภูเขาไกล',l_far),('ทะเลหมอก',l_mist),('ดอยและวัด',l_hill),('หมอกหน้าดอย',lambda p:l_mist(p,8,44,((-290,-96),(120,292)))),('ป่าสน',l_forest),('แก๊งเพื่อน',l_people),('ดอกไม้หน้าฉาก',l_front)]

class Cam:
    """Floor point (X right, Z away, H up) -> screen. y0 near edge, yf far edge where scale is k."""
    def __init__(s,cx,y0,yf,k,D): s.cx,s.y0,s.D=cx,y0,D; s.hy=(yf-y0*k)/(1-k); s.depth=D*(1/k-1)
    def S(s,Z): return s.D/(s.D+Z)
    def P(s,X,Z,H=0): k=s.S(Z); return (s.cx+X*k, s.hy+(s.y0-s.hy)*k-H*k)
    def Zy(s,y): return s.D*((s.y0-s.hy)/(y-s.hy)-1)
def stand(cam,X,Z,sc,body,up=1,skew=0,id=None,op=None):
    x,y=cam.P(X,Z); k=cam.S(Z)*sc
    return f'<g id="{escape(id or "sheet")}" transform="matrix({k:.4f} 0 {-skew*k:.4f} {k*up:.4f} {x:.2f} {y:.2f})"'+(f' opacity="{op}"' if op else '')+f'>{body}</g>'
def scene(cam,X,zs,sc,pre,up=None,skew=None,px=.62,crease=None,lim=None):
    up=up or [1]*8; skew=skew or [0]*8; lim=lim or (-1e4,1e4); cl=lambda x:max(lim[0],min(lim[1],x))
    # meadow and path printed on the page under the sheets
    w=300*sc; a,b=zs[1]+8*sc,zs[7]-34*sc; rim=lambda x0,sd:[(cl(X+x0+sd*(7*sc if i%2 else -5*sc)),a+(b-a)*i/12) for i in range(13)]
    o=poly([cam.P(*p) for p in rim(-w*.97,-1)+rim(w*.97,1)[::-1]],'#cfe6c6')
    ctr=lambda t:X+sc*(64+26*math.sin(t*5.2)*t); c0,c1=zs[3],zs[6]
    o+=poly([cam.P(ctr(i/14)-sc*(34+16*i/14),c0+(c1-c0)*i/14) for i in range(15)]+[cam.P(ctr(i/14)+sc*(34+16*i/14),c0+(c1-c0)*i/14) for i in range(14,-1,-1)],'#fbe3a4')
    for i,(n,fn) in enumerate(LAYERS):
        Z=zs[i]; w=300*sc; u=max(0,min(1,up[i])); d=46*sc*u
        o+=poly([cam.P(X-w,Z),cam.P(X+w,Z),cam.P(X+w+d*.8,Z-d*1.2),cam.P(X-w+d*.8,Z-d*1.2)],INK,op=.12)+poly([cam.P(X-w,Z),cam.P(X+w,Z),cam.P(X+w+d*.3,Z-d*.6),cam.P(X-w+d*.3,Z-d*.6)],INK,op=.12)
        a,b=cam.P(cl(X-w-7*sc),Z),cam.P(cl(X+w+7*sc),Z); o+=path(f'M{f(a[0])} {f(a[1])}H{f(b[0])}',stroke='#5f6c7d',sw=max(1,2.6*sc)) # slot in the page
        if up[i]<=0: continue
        body=fn(f'{pre}{i}') if i else fn(f'{pre}{i}',px)
        if crease is not None and i in (0,1,3): 
            top={0:-292,1:-160,3:-104}[i]; body+=path(f'M{crease} 0V{top}',stroke=INK,sw=1.4,op=.28)+path(f'M{crease+1.6} 0V{top}',stroke='#fff',sw=1.2,op=.5)
        o+=stand(cam,X,Z,sc,body,up[i],skew[i],id=f'ชั้น {i+1} {n}')
    return o

# ---------- desk, book, paper UI
def desk(w,h,cam,step=60,op=.16):
    o=rect(0,0,w,h,DESK); L='#8fd0b6'; z0=cam.Zy(h+10); z=math.floor(z0/step)*step; i=0
    while cam.P(0,z)[1]>-5 and i<90:
        y=cam.P(0,z)[1]; o+=path(f'M0 {f(y)}H{w}',stroke=L,sw=1.6 if round(z/step)%5==0 else .8,op=op*(1.8 if round(z/step)%5==0 else 1)); z+=step; i+=1
    zt=cam.Zy(-5); n=int(w/step)+2
    for j in range(-n,n+1):
        a,b=cam.P(j*step,z0),cam.P(j*step,zt); o+=path(f'M{f(a[0])} {f(a[1])}L{f(b[0])} {f(b[1])}',stroke=L,sw=1.6 if j%5==0 else .8,op=op*(1.8 if j%5==0 else 1))
    return g(o,id='แผ่นรองตัด')
def ruler(x,y,rot=0,L=250):
    o=cut([(rr(0,0,L,34,2),MUS)],.8,1.6)
    for i in range(int((L-16)/6)): o+=path(f'M{8+i*6} 34v{-13 if i%10==0 else -9 if i%5==0 else -5}',stroke=INK,sw=1.1,op=.75)
    return g(o,x=x,y=y,rot=rot,id='ไม้บรรทัด')
def bump(t): return 11*math.e*(t*7)*math.exp(-t*7)
def pageedge(cam,hw,side,Z,ks=1,H=0,ext=0): return [cam.P(side*(hw+ext)*t,Z,H+bump(t)*ks) for t in [i/22 for i in range(23)]]
def book(cam,hw,pre,cover=TOM,ks=1,stack=6,skipright=False):
    """Open book, spine running away from the viewer."""
    dz=cam.depth; m=13*ks; th=stack*3.2*ks; o=''
    base=[cam.P(-hw-m,-m,-th-4*ks),cam.P(hw+m,-m,-th-4*ks),cam.P(hw+m,dz+m,-th),cam.P(-hw-m,dz+m,-th)]
    for a,b,q in ((10,12,.12),(20,26,.10),(34,44,.07)): o+=g(poly(base,'#0b2a26'),x=a*ks,y=b*ks,op=q)
    o+=g(poly(base,dark(cover,.35)),y=6*ks)+poly(base,cover)+poly([cam.P(-hw-m*.5,-m*.5,-th-3*ks),cam.P(hw+m*.5,-m*.5,-th-3*ks),cam.P(hw+m*.5,dz+m*.5,-th),cam.P(-hw-m*.5,dz+m*.5,-th)],'none',light(cover,.55),1.2*ks)
    for sd in (-1,1):
        for i in range(stack,0,-1):
            e=i*2.1*ks; p=pageedge(cam,hw,sd,0,ks,-i*3.2*ks,e)+pageedge(cam,hw,sd,dz,ks,-i*3.2*ks,e)[::-1]; o+=poly(p,'#ffffff' if i%2 else '#dfe6e6','#b9c5c6',.6)
        gid=f'{pre}pg{"L" if sd<0 else "R"}'
        st=[(0,PAPER),(.80,PAPER),(.94,'#e9efee'),(1,'#b9c6c6')] if sd<0 else [(0,'#b9c6c6'),(.05,'#e6edec'),(.17,PAPER),(1,PAPER)]
        o+=lgrad(gid,st,0,0,1,0)+poly(pageedge(cam,hw,sd,0,ks)+pageedge(cam,hw,sd,dz,ks)[::-1],f'url(#{gid})')
    a,b=cam.P(0,0),cam.P(0,dz); o+=path(f'M{f(a[0])} {f(a[1])}L{f(b[0])} {f(b[1])}',stroke='#8d9c9f',sw=1.6*ks)
    return o
def tape(x,y,w,h,c=MUS,rot=0,op=.86):
    n=4; z='M0 0'+''.join(f'L{f(3 if i%2 else 0)} {f(h/8*i)}' for i in range(1,9))+f'L{f(w)} {f(h)}'+''.join(f'L{f(w-(3 if i%2 else 0))} {f(h-h/8*i)}' for i in range(1,9))+'Z'
    st=''.join(poly([(a,0),(a+5,0),(a+5-h*.4,h),(a-h*.4,h)],light(c,.5),op=.7) for a in range(12,int(w)-6,13))
    return g(path(z,INK,op=.12).replace('M0 0','M1 2',1),path(z,c),st,x=x,y=y,rot=rot,op=op,id='เทปวาชิ')
def sheet(x,y,w,h,c=PAPER,r=3,sh=1,edge=0): return cut([(rr(x,y,w,h,r),c)],sh,edge)
def stitch(d,c=TOM,sw=3,dash='9 7'): return g(path(d,stroke=INK,sw=sw,dash=dash,op=.22),y=2.4,x=1.4)+path(d,stroke=c,sw=sw,dash=dash)
def ppin(x,y,c,s=1,star=False):
    """Folded paper map pin, tip on (x,y)."""
    d='M0 0C-3 -12 -15 -18 -15 -30A15 15 0 1 1 15 -30C15 -18 3 -12 0 0Z'
    return g(path('M0 0L16 -7L26 -9Q32 -5 24 -1Z',INK,op=.2),cut([(d,c)],.35,2.4,.75),path('M0 0C3 -12 15 -18 15 -30A15 15 0 0 0 0 -45Z',dark(c,.18)),ell(0,-30,6.4,None,PAPER),x=x,y=y,s=s,id='หมุดกระดาษ')
def label(x,y,s,size=13,anchor='l',c=None,h=22):
    """Small paper label; (x,y) is its left/right/centre at mid height."""
    w=textw(s,size)+14+(10 if c else 0); X={'l':x,'r':x-w,'m':x-w/2}[anchor]
    return g(cut([(rr(X,y-h/2,w,h,2.5),PAPER)],.35,0),(rect(X,y-h/2,5,h,c,1) if c else ''),T(X+7+(6 if c else 0),y+size*.36,s,size,INK,600),id='ป้าย '+s)
def flagpin(x,y,h,s,c=TOM,size=14):
    """Pin head on a stem at a scene point, name tag centred above."""
    w=textw(s,size)+42; b=size*1.85
    return g(path(f'M0 0V{-h}',stroke=INK,sw=2.6)+path(f'M-.6 0V{-h}',stroke='#fff',sw=1),ell(0,0,3.6,2.6,INK,.5),cut([(f'M{f(-w/2)} {f(-h-b)}H{f(w/2)}V{f(-h)}H6L0 {f(-h+7)}L-6 {f(-h)}H{f(-w/2)}Z',PAPER)],.45,0),ell(-w/2+13,-h-b/2,5,None,c),ell(-w/2+13,-h-b/2,1.8,None,PAPER),T(-w/2+23,-h-b/2+size*.36,s,size,INK,600),x=x,y=y,id='หมุด '+s)
def sticker(x,y,r,i,idp): 
    jk,hair,skin=FR[i][0],FR[i][1],FR[i][2]
    return g(ell(3,4,r+3,None,INK,.2),avatar(0,0,r,skin,hair,jk,['#cfe3f5','#fde9b8','#d5ecd3','#fbdbe2'][i],PAPER,idp),x=x,y=y,id='สติกเกอร์เพื่อน')
def tagbtn(x,y,w,h=46,s='เพิ่มทริป',size=17):
    """Add-trip paper tag with string."""
    d=f'M16 0H{w-3}Q{w} 0 {w} 3V{h-3}Q{w} {h} {w-3} {h}H16L0 {h-14}V14Z'
    return g(path(f'M12 {h/2}C-22 {h/2-4} -12 {-h*.5} -34 {-h*1.4}',stroke=MUS,sw=2.4),cut([(d,PAPER)],.8,0),path(f'M20 5H{w-6}V{h-5}H20',stroke='#c5ced2',sw=1.2,dash='5 4'),ell(13,h/2,5,None,DESK),ell(13,h/2,7,None,'none',stroke=TOM,sw=2.4),ell(38,h/2,11,None,TOM),path(f'M33 {h/2}H43M38 {h/2-5}V{h/2+5}',stroke='#fff',sw=2.6),T(56,h/2+size*.36,s,size,INK,700),x=x,y=y,id='ปุ่ม '+s)
def arrowbtn(x,y,dr,r=24):
    return g(cut([(circ(0,0,r),PAPER)],.7,0),path(f'M{-dr*5} -8L{dr*4} 0L{-dr*5} 8',stroke=INK,sw=3.2),x=x,y=y,id='พลิกหน้า')
def brand(x,y,s=1):
    b=sheet(0,0,206,50,sh=.8)+g(cut([(pl([(2,30),(20,34),(20,12),(2,8)]),TOM),(pl([(38,30),(20,34),(20,12),(38,8)]),dark(TOM,.15))],.3,1.4),cut([(pl([(8,20),(16,3),(22,13),(27,6),(33,20)]),LEAF)],.2,1.2),x=14,y=9)+T(62,33,'Trip Tracker',22,INK,700)
    return g(b,tape(178,-13,46,16,SKY,20),x=x,y=y,s=s,id='ชื่อแอป')

# ---------- folded map of Thailand
def tmap(pr,W,H,kx,ky,ox,oy,cols=3,rows=4,z=4,sea='#cfe3f3',land='#7dbb74',sh=1):
    """pr(u,v,h) maps sheet units to screen. Returns (svg, lonlat->screen)."""
    fold=lambda i:(z if i%2 else -z); o=''
    grid=[[pr(W*i/cols,H*j/rows,fold(i+j)) for i in range(cols+1)] for j in range(rows+1)]
    rim=grid[0]+[r[-1] for r in grid[1:]]+grid[-1][-2::-1]+[r[0] for r in grid[-2:0:-1]]
    o+=g(poly(rim,INK),x=9*sh,y=11*sh,op=.10)+g(poly(rim,INK),x=4*sh,y=5*sh,op=.16)+poly(rim,PAPER,PAPER,4*sh)+poly(rim,sea)
    q=lambda lo,la:pr((lo-97.4)*kx+ox,(20.45-la)*ky+oy,0)
    pts=[q(*p) for p in TH]; o+=g(poly(pts,INK),x=3*sh,y=4*sh,op=.18)+g(poly(pts,light(land,.65),light(land,.65),2.4*sh),x=-.8,y=-1)+poly(pts,land)
    hills=[(98.4,18.2),(99.3,17.7),(98.6,17.0),(100.3,17.9),(98.9,15.6),(101.9,16.7),(99.0,14.2)]
    for lo,la in hills: x,y=q(lo,la); k=8*sh; o+=path(pl([(x-k,y),(x+k,y),(x,y-k*1.15)]),'#5da061')+path(pl([(x,y),(x+k,y),(x,y-k*1.15)]),'#4a8a52')
    for lo,la in ((103.6,15.6),(103.9,17.0),(102.6,15.2),(100.0,16.0),(100.2,15.2)): x,y=q(lo,la); o+=ell(x,y,3.2*sh,2.4*sh,'#a5d394')+ell(x+7*sh,y+3*sh,3.2*sh,2.4*sh,'#a5d394')
    for j in range(rows):
        for i in range(cols):
            c=[grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]]
            o+=poly(c,'#2f6fb3' if (i+j)%2 else '#ffffff',op=.13 if (i+j)%2 else .16)
    for i in range(1,cols): o+=path('M'+'L'.join(f'{f(r[i][0])} {f(r[i][1])}' for r in grid),stroke='#ffffff',sw=1.4*sh,op=.75)
    for j in range(1,rows): o+=path('M'+'L'.join(f'{f(x)} {f(y)}' for x,y in grid[j]),stroke='#ffffff',sw=1.4*sh,op=.75)
    return o,q
def wave(x,y,s=1): return path(f'M{f(x)} {f(y)}q{f(5*s)} {f(-5*s)} {f(10*s)} 0t{f(10*s)} 0t{f(10*s)} 0',stroke='#8fb7da',sw=1.8*s)

# ---------- props on the desk
def scissors(x,y,s=1,rot=0):
    b=[('M-5 0L-26 -150Q-18 -152 -14 -140L7 0Z','#dfe6ea'),('M5 0L26 -150Q18 -152 14 -140L-7 0Z','#c3ced6')]
    hd=''.join(cut([(limb(0,-4,k*20,38,11),c)],.7,1.8)+g(ell(4,6,19,25,'none',.2,INK,10),ell(-.8,-1,19,25,'none',None,light(c,.5),11.5),ell(0,0,19,25,'none',None,c,10),x=k*25,y=62,rot=-k*14) for k,c in ((-1,TOM),(1,dark(TOM,.12))))
    return g(cut(b,.8,1.4),hd,ell(0,-6,5,None,'#8795a1'),ell(0,-6,2,None,PAPER),x=x,y=y,s=s,rot=rot,id='กรรไกร')
def pencil(x,y,L=230,s=1,rot=0,c=MUS): return g(cut([(pl([(0,-9),(L,-9),(L,9),(0,9)]),c),(pl([(0,-9),(0,9),(-26,0)]),'#f3d3a8'),(rr(L,-9,12,18,1),'#c3ced6'),(rr(L+12,-9,18,18,5),PINK)],.8,1.2),rect(0,3,L,6,dark(c,.15)),rect(0,-9,L,5,light(c,.35)),path('M-26 0L-17 -3V3Z',INK),x=x,y=y,s=s,rot=rot,id='ดินสอ')
def roll(x,y,r=44,c=SKY): return g(ell(8,14,r,r*.8,INK,.2),ell(0,8,r,r*.8,dark(c,.25)),ell(0,0,r,r*.8,c),ell(0,0,r*.86,r*.69,'none',stroke=light(c,.4),sw=1.4),ell(0,0,r*.62,r*.5,'#e9d6b8'),ell(0,2,r*.52,r*.41,DESK),x=x,y=y,id='ม้วนเทป')
def scrap(x,y,c,rot,s=1): return g(cut([(pl([(0,0),(34,-8),(40,14),(20,24),(4,18)]),c)],.5,1.4),x=x,y=y,rot=rot,s=s,id='เศษกระดาษ')

PINS=[('น่าน',SKY,'l',12,-14,.8),('เลย',SKY,'l',12,-14,.8),('เขาใหญ่',MUS,'l',12,-14,.8),('อยุธยา',MUS,'r',-12,-18,.8),('กรุงเทพ',INK,'r',-12,-3,.7),('เกาะช้าง',TOM,'l',12,-12,.8),('กระบี่',MUS,'l',12,-14,.8),('ภูเก็ต',TOM,'r',-12,-10,.8),('เชียงใหม่',TOM,'r',-18,-30,1.25)]
def desktop():
    W,H=1280,800; cam=Cam(622,742,296,.78,2300); hw=528
    o=desk(W,H,cam)+ruler(236,-8,-3)
    o+=scissors(58,296,.95,28)+roll(424,142,46,SKY)+pencil(236,214,150,.95,-14)+scrap(296,104,PINK,18)+scrap(446,226,MUS,-30,.8)+scrap(1020,150,LEAF,12,.9)+scrap(1086,226,TOM,70,.8)
    # tabs sit under the page block, so they are drawn before the book
    tabs=''; Zs=[(560,436),(424,300),(288,164)]
    for i,((n,k,c),(z1,z0)) in enumerate(zip(GROUPS,Zs)):
        a=i==0; ln=156 if a else 140
        p=[cam.P(hw-20,z0),cam.P(hw+ln-12,z0),cam.P(hw+ln,z0+14),cam.P(hw+ln,z1-14),cam.P(hw+ln-12,z1),cam.P(hw-20,z1)]
        q=[cam.P(hw+14,z0+14),cam.P(hw+ln-16,z0+14),cam.P(hw+ln-16,z1-14),cam.P(hw+14,z1-14)]; row=lambda t:(q[3][0]+(q[0][0]-q[3][0])*t+10,q[3][1]+(q[0][1]-q[3][1])*t)
        tabs+=g(cut([(pl(p),c)],.9,2.4,.5),poly(q,PAPER),T(*row(.44),n,16,INK,700 if a else 600),T(*row(.84),f'{k} ทริป',14,GRAY if not a else '#b32f1a',600),id=f'แท็บ {n}')
    o+=tabs+g(book(cam,hw,'cD'),id='หนังสือ')
    # map on left page
    MX,MZ,MW,MD=-506,22,340,632
    pr=lambda u,v,h:cam.P(MX+u,MZ+MD-v,h)
    m,q=tmap(pr,MW,MD,28.5,38.5,56,30)
    for u,v in ((40,430),(238,470),(222,560),(26,560),(270,60)): m+=wave(*pr(u,v,0),.95)
    a,b=q(*PLACES['กรุงเทพ']),q(*PLACES['เชียงใหม่']); m+=stitch(f'M{f(a[0])} {f(a[1])}C{f(a[0]-34)} {f(a[1]-50)} {f(b[0]+44)} {f(b[1]+70)} {f(b[0])} {f(b[1])}',TOM,3)
    for n,c,s,dx,dy,k in sorted(PINS,key=lambda t:-PLACES[t[0]][1]):
        x,y=q(*PLACES[n]); m+=ppin(x,y,c,k)
    for n,c,s,dx,dy,k in PINS: x,y=q(*PLACES[n]); m+=label(x+dx,y+dy,n,15 if k>1 else 13,s,None,26 if k>1 else 21)
    bx,by=pr(262,520,0); m+=cut([(f'M{f(bx-16)} {f(by-4)}Q{f(bx)} {f(by+3)} {f(bx+16)} {f(by-4)}L{f(bx+10)} {f(by+7)}H{f(bx-10)}Z',TOM),(pl([(bx,by-6),(bx,by-30),(bx+15,by-8)]),PAPER)],.4,1.2)
    x,y=pr(0,0,0); m+=tape(x-16,y-4,54,18,MUS,-18)
    x,y=pr(MW,MD,0); m+=tape(x-32,y-14,54,18,PINK,-16)
    o+=g(m,id='แผนที่พับ')
    SX=182; zs=[650,588,528,470,414,356,276,206]
    # journal note on the front of the right page
    n=T(664,650,'หนาวแรกบนดอย',28,INK,700)+T(664,676,'เชียงใหม่  12-15 ธ.ค. 2568',15,GRAY,500)+T(664,704,'ตื่นตีห้าไปดูทะเลหมอก หนาวจนมือชา',15)+T(664,727,'แต่คุ้มมาก',15)
    n+=path('M664 713H905M664 736H905',stroke='#a9c8e6',sw=1.2)
    for i in range(4): n+=sticker(962+i*35,638,17,i,f'cDa{i}')
    n+=g(sheet(944,672,150,46,BTN,5,.7),path(rr(949,677,140,36,3),stroke='#ffd9d0',sw=1.3,dash='5 4'),T(1019,701,'เปิดอ่านทริป',16,'#ffffff',700,'middle'),id='ปุ่ม เปิดอ่านทริป')
    o+=scene(cam,SX,zs,1,'cD',crease=-SX,lim=(-hw+6,hw-6))+g(n,id='บันทึกข้างฉาก')
    for (lx,lh,Z,h,s,c) in ((48,300,zs[3],8,'ดอยสุเทพ',TOM),(-226,112,zs[3],64,'ม่อนแจ่ม',TOM),(206,100,zs[6],36,'ถนนคนเดิน',TOM)): x,y=cam.P(SX+lx,Z,lh); o+=flagpin(x,y,h,s,c)
    o+=arrowbtn(48,612,-1)+T(48,658,'ภูเก็ต',14,'#ffffff',600,'middle')+arrowbtn(1212,694,1)+T(1212,740,'เกาะช้าง',14,'#ffffff',600,'middle')
    o+=brand(32,30)+tagbtn(1086,32,156,48)
    return o

def mobile_home():
    W,H=390,844; cam=Cam(158,792,272,.80,1500); hw=150; zf=cam.Zy(522); dz=cam.depth
    o=desk(W,H,cam,44)+statusbar('#ffffff',font=FT)+scrap(18,150,MUS,20,.7)+scrap(340,176,PINK,-14,.7)+pencil(358,322,136,.95,84,SKY)
    # tabs
    for i,(n,k,c) in enumerate(GROUPS):
        y=540+i*66; a=i==0; e=390 if a else 386
        o+=g(cut([(f'M290 {y}H{e-6}Q{e} {y} {e} {y+6}V{y+50}Q{e} {y+56} {e-6} {y+56}H290Z',c)],.7,2,.5),sheet(312,y+6,e-317,44,sh=0,r=3),T(318,y+25,n,13,INK,700 if a else 600),T(318,y+43,f'{k} ทริป',13,GRAY if not a else '#b32f1a',500),id=f'แท็บ {n}')
    # book: fold runs left-right
    m=8; base=[cam.P(-hw-m,-m,-14),cam.P(hw+m,-m,-14),cam.P(hw+m,dz+m,-10),cam.P(-hw-m,dz+m,-10)]
    b=g(poly(base,'#0b2a26'),x=10,y=12,op=.14)+g(poly(base,'#0b2a26'),x=18,y=22,op=.10)+g(poly(base,dark(TOM,.35)),y=5)+poly(base,TOM)
    for i in range(4,0,-1): b+=poly([cam.P(-hw-i*1.5,0,-i*2.8),cam.P(hw+i*1.5,0,-i*2.8),cam.P(hw+i*1.5,dz,-i*2.8),cam.P(-hw-i*1.5,dz,-i*2.8)],'#ffffff' if i%2 else '#dfe6e6','#b9c5c6',.6)
    b+=lgrad('cMt',[(0,PAPER),(.8,PAPER),(.95,'#e6edec'),(1,'#b9c6c6')])+lgrad('cMb',[(0,'#b9c6c6'),(.05,'#e6edec'),(.16,PAPER),(1,PAPER)])
    b+=poly([cam.P(-hw,zf),cam.P(hw,zf),cam.P(hw,dz),cam.P(-hw,dz)],'url(#cMt)')
    # next spread shows under the curled corner
    nx,ny=cam.P(hw,0); b+=poly([(nx-70,ny-72),(nx,ny-72),(nx,ny),(nx-70,ny)],'#f9cf6b')
    c1,c2=(nx-62,ny),(nx-1.6,ny-60)
    b+=path(f'M{f(cam.P(-hw,0)[0])} {f(ny)}H{f(c1[0])}L{f(c2[0])} {f(c2[1])}L{f(cam.P(hw,zf)[0])} 522H{f(cam.P(-hw,zf)[0])}Z','url(#cMb)')
    b+=path(f'M{f(c1[0]+4)} {f(c1[1])}L{f(c2[0]+2)} {f(c2[1]+4)}L{f(c2[0]+1)} {f(c2[1]+18)}L{f(c1[0]+20)} {f(c1[1])}Z',INK,op=.16)
    b+=cut([(f'M{f(c1[0])} {f(c1[1])}Q{f(c1[0]-2)} {f(c1[1]-30)} {f(c1[0]+5)} {f(c1[1]-52)}Q{f(c1[0]+30)} {f(c1[1]-58)} {f(c2[0])} {f(c2[1])}Z','#e8eef0')],.4,1.4)
    a,c=cam.P(-hw,zf),cam.P(hw,zf); b+=path(f'M{f(a[0])} 522H{f(c[0])}',stroke='#8d9c9f',sw=1.4)
    o+=g(b,id='หนังสือแนวตั้ง')
    span=dz-zf; zs=[zf+span*t for t in (.93,.84,.74,.63,.52,.40,.24,.09)]
    o+=scene(cam,6,zs,.565,'cM',lim=(-hw+3,hw-3))
    for (lx,lh,i,h,s) in ((48,298,3,4,'ดอยสุเทพ'),(-190,116,3,44,'ม่อนแจ่ม'),(196,104,6,30,'ถนนคนเดิน')): x,y=cam.P(6+lx*.565,zs[i],lh*.565); o+=flagpin(x,y,h,s,TOM,13)
    # lower page
    n=T(32,562,'หนาวแรกบนดอย',23,INK,700)+T(32,586,'เชียงใหม่  12-15 ธ.ค. 2568',14,GRAY,500)
    pr=lambda u,v,h:(26+u+h*.4,602+v-h*.3)
    mp,q=tmap(pr,112,172,9.2,10.4,18,8,3,4,3,sh=.55)
    a,b2=q(*PLACES['กรุงเทพ']),q(*PLACES['เชียงใหม่']); mp+=stitch(f'M{f(a[0])} {f(a[1])}Q{f(a[0]-14)} {f(a[1]-34)} {f(b2[0])} {f(b2[1])}',TOM,2,'5 4')
    for nme,c,s,dx,dy,k in sorted(PINS,key=lambda t:-PLACES[t[0]][1]): x,y=q(*PLACES[nme]); mp+=ppin(x,y,c,.62 if k>1 else .34)
    n+=g(mp,tape(116,594,34,12,MUS,20),id='แผนที่เล็ก')
    n+=lines(152,622,['ตื่นตีห้าไปดูทะเลหมอก','หนาวจนมือชา','แต่คุ้มมาก'],14,1.62,fill=INK,font=FT)+path('M152 628H300M152 651H300M152 674H300',stroke='#a9c8e6',sw=1)
    for i in range(4): n+=sticker(166+i*27,699,13.5,i,f'cMa{i}')
    n+=g(sheet(150,726,96,44,BTN,5,.6),path(rr(154,730,88,36,3),stroke='#ffd9d0',sw=1.2,dash='5 4'),T(198,754,'เปิดอ่าน',15,'#ffffff',700,'middle'),id='ปุ่ม เปิดอ่าน')
    o+=g(n,id='หน้าล่าง')
    o+=g(T(354,764,'หน้าถัดไป',13,'#ffffff',500,'middle'),T(354,784,'เกาะช้าง',14,'#ffffff',700,'middle'),path('M334 802H372M364 795L372 802L364 809',stroke=MUS,sw=2.6),id='คำใบ้ปัดหน้า')
    o+=brand(16,56,.88)+tagbtn(236,55,140,46,size=16)+homebar('#ffffff')
    return o

def photo(x,y,w,h,rot,body,pid,cap=None,tc=MUS,b=8):
    ch=30 if cap else b
    return g(cut([(rr(-w/2-b,-h/2-b,w+2*b,h+b+ch,2),'#ffffff')],.8,0),clip(pid,rect(-w/2,-h/2,w,h,'#000'),body),(T(0,h/2+20,cap,14,INK,600,'middle') if cap else ''),tape(-28,-h/2-b-9,56,17,tc,-5),x=x,y=y,rot=rot,id='รูป '+(cap or 'ทะเลหมอก'))
def mobile_trip():
    W,H=390,844; cam=Cam(195,844,0,.86,4000); o=desk(W,H,cam,40)+statusbar('#ffffff',font=FT)
    for i in range(4,0,-1): o+=sheet(14+i*2,104+i*2,364,800,'#ffffff' if i%2 else '#d3dcdc',4,0 if i<4 else 1)
    o+=rect(14,104,364,760,PAPER)
    o+=lgrad('cTg',[(0,'#c3cecd'),(.6,'#eaf0ef'),(1,PAPER)],0,0,1,0)+rect(14,104,26,760,'url(#cTg)')+stitch('M24 112V842',SKY,2.4,'12 9')
    # header
    o+=arrowbtn(38,74,-1,22)+g(cut([(f'M88 104V62Q88 54 96 54H216Q224 54 224 62V104Z',TOM)],.4,2,.5),sheet(97,62,118,34,sh=0),T(156,84,'แก๊งเพื่อน',15,INK,700,'middle'),id='แท็บ แก๊งเพื่อน')
    o+=g(cut([(circ(0,0,22),PAPER)],.7,0),path('M-8 8L-6 1L5 -10L10 -5L-1 6Z','none',INK,2.4),path('M2 -7L7 -2',stroke=INK,sw=2.2),x=350,y=74,id='แก้ไข')
    # hero photo: mist sea
    hw,hh=310,176; hb=rect(-hw/2,-hh/2,hw,hh,SKY)
    for fn,dx,dy,s in ((l_sky,0,56,.68),(l_far,0,58,.58),(l_mist,0,66,.62),(l_hill,-6,96,.6),(lambda p:l_mist(p,8,52,((-290,-70),(80,292))),0,92,.6)): hb+=g(fn('cTh'+str(dy)),x=dx,y=dy,s=s)
    for i in range(4): hb+=friend(i,-54+i*40,.72,98)
    o+=photo(207,218,hw,hh,-1.6,hb,'cTp0')+g(tape(326,120,58,18,PINK,38))
    o+=T(48,356,'หนาวแรกบนดอย',27,INK,700)+T(48,381,'เชียงใหม่  12-15 ธ.ค. 2568',15,GRAY,500)
    for i in range(4): o+=sticker(278+i*25,374,13.5,i,f'cTa{i}')
    # note
    o+=g(sheet(48,402,316,92,'#dcebf7',2,.7),path('M48 434H364M48 462H364',stroke='#9dc0de',sw=1.1),T(64,427,'ตื่นตีห้าไปดูทะเลหมอก',16,INK,500),T(64,455,'หนาวจนมือชา แต่คุ้มมาก',16,INK,500),tape(172,393,56,17,MUS,-4),dog(326,.95,489),id='โน้ต')
    # stops on a stitched line
    o+=T(48,530,'เส้นทาง',18,INK,700)+T(364,530,'3 จุด',14,GRAY,500,'end')
    p1=rect(-60,-60,120,120,SKY)+ell(4,-6,44,None,'#fbdc8d')+ell(4,-6,30,None,TOM)+chedi2(-6,44,.62)+viharn(38,46,.5)+cut([('M-60 60V40Q-10 28 60 42V60Z',LEAF)],.4,1.6)
    p2=rect(-60,-60,120,120,'#a9cdee')+cut([(cloudd(22,-26,.7),PAPER)],.4,0)+cut([('M-60 60V4Q-20 -26 20 0T60 0V60Z','#8cc97f')],.4,1.6)+''.join(path(f'M-60 {14+i*14}Q-16 {-12+i*12} 60 {16+i*13}V60H-60Z',['#57a067','#8cc97f','#3f8a55'][i])+path(f'M-60 {14+i*14}Q-16 {-12+i*12} 60 {16+i*13}',stroke='#e2f3d3',sw=1.4) for i in range(3))+tent2(-18,.46,30)+sakura(30,.52,34)+pine2(-44,40,PINE,24)
    p3=rect(-60,-60,120,120,'#26345c')+path('M-60 -32Q0 -12 60 -34',stroke='#fff',sw=1.2)+''.join(lantern(x,y,.8,c) for x,y,c in ((-36,-12,MUS),(-12,-8,TOM),(12,-8,PINK),(36,-12,MUS)))+stall(-24,.52,44,TOM)+stall(28,.52,44,SKY,1)+path('M-60 60V44H60V60Z','#54648f')+friend(3,2,.46,56)
    for i,(x,y,r,b,c,t,d) in enumerate(((98,622,-3,p1,'ดอยสุเทพ',SKY,'12 ธ.ค.'),(206,650,2.5,p2,'ม่อนแจ่ม',MUS,'13 ธ.ค.'),(314,622,-2,p3,'ถนนคนเดิน',PINK,'14 ธ.ค.'))):
        o+=photo(x,y,84,84,r,b,f'cTp{i+1}',c,t,6)+T(x,y+91,d,13,GRAY,500,'middle')
    o+=stitch('M58 578C72 540 142 536 166 606C186 546 236 530 274 578',TOM,3)
    for i,(x,y) in enumerate(((58,578),(166,606),(274,578))): o+=g(cut([(circ(0,0,13),BTN)],.4,2,.8),T(0,5,str(i+1),14,'#ffffff',700,'middle'),x=x,y=y,id=f'จุดที่ {i+1}')
    # sticky action
    o+=g(sheet(48,766,316,50,BTN,6,.8),path(rr(53,771,306,40,4),stroke='#ffd9d0',sw=1.3,dash='6 5'),cut([(pl([(118,802),(136,802),(136,786),(118,782)]),PAPER),(pl([(154,802),(136,802),(136,786),(154,782)]),'#ffd9d0')],0,0),T(222,797,'กางฉากป๊อปอัป',17,'#ffffff',700,'middle'),id='ปุ่ม กางฉากป๊อปอัป')
    return o+homebar(INK)

def motion():
    W,H=1280,340; o=desk(W,H,Cam(640,340,0,.8,1400),40,.12)
    caps=[('0.0 วิ','แตะทริป หน้ากระดาษยังแบน'),('0.2 วิ','พลิกหน้า ฉากพับซ่อนอยู่ข้างใต้'),('0.5 วิ','แต่ละชั้นลุกขึ้น จากหลังมาหน้า'),('0.9 วิ','เด้งแล้วนิ่ง เครื่องบินไถลผ่าน')]
    hw=134; sc=.41
    for i,(t,c) in enumerate(caps):
        cx=164+i*317; cam=Cam(cx,264,166,.84,900); dz=cam.depth; pre=f'cS{i}'
        zs=[dz*k for k in (.96,.86,.75,.64,.53,.42,.25,.09)]
        b=book(cam,hw,pre,TOM,.45,5)
        P=lambda X,Z,HH=0:cam.P(X,Z,HH)
        ln=lambda *p,**k:path('M'+'L'.join(f'{f(a)} {f(d)}' for a,d in p),**k)
        if i==0:
            # closed left-hand sheet still lying flat on top: printed cover of this spread
            pg=lambda u,v:P(12+u*108,dz*(.1+v*.8))
            b+=poly([pg(0,0),pg(1,0),pg(1,1),pg(0,1)],'#d9e8f5')+poly([pg(0,0),pg(1,0),pg(1,.34),pg(.62,.62),pg(.4,.4),pg(.2,.55),pg(0,.3)],'#7dbb74')+ell(*pg(.76,.74),9,6,TOM)
            for k in range(4): b+=ln(P(-118,dz*(.25+k*.17)),P(-30-(k%2)*22,dz*(.25+k*.17)),stroke='#b5c4cc',sw=2)
            x,y=P(hw-10,10); b+=cut([(f'M{f(x-26)} {f(y+2)}Q{f(x-18)} {f(y-20)} {f(x+4)} {f(y-26)}L{f(x-2)} {f(y-16)}Q{f(x-14)} {f(y-12)} {f(x-26)} {f(y+2)}Z','#e4ebed')],.4,1.2)
            for r in (13,21): b+=ell(x-2,y-8,r,r*.8,'none',stroke=MUS,sw=2.2,op=1 if r<15 else .5)
            b+=g(cut([('M-4 0C-5 -10 5 -10 5 0V14L18 18Q24 20 22 30L18 46H-2L-14 26Q-14 18 -4 22Z','#f2c19a'),(rr(-4,44,24,14,3),SKY)],.5,2.6,.95),x=x,y=y-8,s=.8,rot=-24,id='นิ้วแตะ')
            b+=path(f'M{f(cx+128)} 158Q{f(cx+106)} 112 {f(cx+52)} 108M{f(cx+62)} 100L{f(cx+50)} 108L{f(cx+61)} 117',stroke=MUS,sw=3)
        if i==1:
            up=[.16,.14,.10,.10,.07,.09,.07,.08]; b+=scene(cam,0,zs,sc,pre,up,[.35]*8)
            # page swinging over the spine with ghosts at earlier angles
            def leaf(a):
                r=math.radians(a); X,Hh=hw*math.cos(r),hw*math.sin(r)*.92; B=18*math.sin(r)
                n0,n1=P(0,0),P(X,0,Hh); f0,f1=P(0,dz),P(X,dz,Hh); m0,m1=P(X*.45-B,0,Hh*.62),P(X*.45-B,dz,Hh*.62)
                return f'M{f(n0[0])} {f(n0[1])}Q{f(m0[0])} {f(m0[1])} {f(n1[0])} {f(n1[1])}L{f(f1[0])} {f(f1[1])}Q{f(m1[0])} {f(m1[1])} {f(f0[0])} {f(f0[1])}Z'
            for a,q in ((28,.22),(52,.36),(76,.5)): b+=path(leaf(a),'#ffffff',PAPER,1.2,op=q)
            b+=cut([(leaf(112),'#edf2f3')],.7,2,.9)+path(leaf(112),stroke='#b9c5c6',sw=1)
            x,y=P(0,dz*.5,0); b+=path(f'M{f(x+118)} {f(y-52)}Q{f(x+86)} {f(y-128)} {f(x+16)} {f(y-142)}',stroke=MUS,sw=3,dash='7 6')+path(f'M{f(x+27)} {f(y-150)}L{f(x+14)} {f(y-142)}L{f(x+26)} {f(y-133)}',stroke=MUS,sw=3)
        if i==2:
            up=[1,.94,.86,.70,.55,.42,.26,.12]; sk=[0,.02,.05,.10,.16,.22,.28,.34]
            ghosts=stand(cam,0,zs[3],sc,path(HILL,stroke='#ffffff',sw=4,dash='12 10',op=.95),1,id='เงาเป้าหมาย')
            b+=scene(cam,0,zs,sc,pre,up,sk,px=.02)+ghosts
            for j,(x0,h) in enumerate(((-146,96),(146,96),(-140,44),(140,44))):
                X,Y=P(x0,zs[1 if j<2 else 5]); d=1 if x0>0 else -1; b+=path(f'M{f(X+d*2)} {f(Y-8)}Q{f(X+d*12)} {f(Y-h*.55)} {f(X+d*2)} {f(Y-h)}M{f(X+d*9-(4 if d<0 else -2))} {f(Y-h+10)}L{f(X+d*2)} {f(Y-h)}L{f(X-d*5)} {f(Y-h+9)}',stroke=MUS,sw=2.6)
        if i==3:
            b+=stand(cam,0,zs[0],sc,path(ARCH,'#ffffff',op=.28)+path(ARCH,stroke='#fff',sw=4,dash='12 9'),1.10,id='เด้งเกิน')
            b+=scene(cam,0,zs,sc,pre,px=.86)
            sl=''.join(path(d,stroke=MUS,sw=7,op=q) for d,q in (('M-246 -168Q-190 -246 -104 -276',.95),('M-262 -118Q-256 -140 -246 -160',.5)))
            b+=stand(cam,0,zs[0],sc,g(plane(-218,-206,1.0,-46),op=.35)+g(plane(-168,-250,1.05,-34),op=.6)+plane(-74,-286,1.35,-12),id='เครื่องบินไถล')
            for sg in (-1,1):
                X,Y=P(sg*140,zs[1]); b+=path(f'M{f(X+sg*2)} {f(Y-70)}q{sg*7} -8 0 -16t0 -16M{f(X+sg*12)} {f(Y-74)}q{sg*6} -7 0 -14t0 -14',stroke=MUS,sw=2.6)
        o+=g(b,id=f'เฟรม {i+1}')
        o+=g(sheet(cx-hw-8,287,54,26,MUS,3,.4),T(cx-hw+19,305,t,14,INK,700,'middle'),T(cx-hw+56,305,c,14.5,'#ffffff',500),id='คำบรรยาย '+t)
        if i<3: o+=path(f'M{cx+158-4} 222l8 7l-8 7',stroke='#8fd0b6',sw=3)
    return o

SCREENS={'desktop':(1280,800,desktop()),'mobile_home':(390,844,mobile_home()),'mobile_trip':(390,844,mobile_trip()),'motion':(1280,340,motion())}
if __name__=='__main__': preview(SCREENS,'c')
