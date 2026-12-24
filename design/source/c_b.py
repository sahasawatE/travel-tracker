"""Concept B: แผนที่ตัวต่อ (Tile Map). Thailand as hexagonal toy tiles on a tilted board."""
from lib import *
INK='#101a4d'; SEA='#2444c4'; MUTE='#4d5a94'; LIP='#b9c4ee'; LINE='#e1e6f8'
# top, rim highlight, left / front / right side
COL={'none':('#f3f5ff','#ffffff','#d3daf5','#b9c4ec','#99a7dc'),
     'friends':('#ff5c9a','#ff8fba','#ee3f84','#d22c73','#ab1c62'),
     'family':('#ffc52e','#ffdc7a','#f2a91a','#dd8d0c','#b96f06'),
     'solo':('#22cf9d','#6ce6c3','#12b48c','#0a987c','#087a6b')}
DEEP={'friends':'#ab1c62','family':'#8a5200','solo':'#066353'}
GN={'friends':'แก๊งเพื่อน','family':'ครอบครัว','solo':'ส่วนตัว'}
GC={'friends':8,'family':6,'solo':4}
# place: (group, trips there) -> 14 provinces, 18 trips
VIS={'เชียงใหม่':('friends',3),'ภูเก็ต':('friends',2),'เกาะช้าง':('friends',1),'หัวหิน':('friends',1),'กาญจนบุรี':('friends',1),
     'กรุงเทพ':('family',2),'กระบี่':('family',1),'เขาใหญ่':('family',1),'อยุธยา':('family',1),'ขอนแก่น':('family',1),
     'น่าน':('solo',1),'เลย':('solo',1),'เชียงราย':('solo',1),'อุบลราชธานี':('solo',1)}
assert len(VIS)==14 and all(sum(n for k,n in VIS.values() if k==q)==GC[q] for q in GC)
ISL={'ภูเก็ต':(97.72,7.55),'เกาะสมุย':(100.72,9.62),'เกาะช้าง':(101.75,11.45)}  # nudged offshore so they read as separate tiles

# ---------- hex tile, X,Y = ground centre on screen, r in px, k = camera tilt
def hx(X,Y,r,k): return [(X+r*math.cos(math.pi/3*i),Y+r*math.sin(math.pi/3*i)*k) for i in range(6)]
def tile(X,Y,r,h,c='none',k=.6,layers=1,shade=(),sel=False,cols=None):
    T,R,A,B,C=cols or COL[c]; P=hx(X,Y,r,k); up=lambda p,z:(p[0],p[1]-z); o=''
    for (a,b),q in (((2,3),A),((1,2),B),((0,1),C)): o+=poly([P[a],P[b],up(P[b],h),up(P[a],h)],q,q,.6)
    for n in range(1,layers):  # groove between stacked pieces
        z=h*n/layers; e=max(1,min(r*.03,h/layers*.12))
        for (a,b),q in (((2,3),A),((1,2),B),((0,1),C)): o+=poly([up(P[a],z),up(P[b],z),up(P[b],z+e),up(P[a],z+e)],dark(C,.4,INK))+poly([up(P[a],z-e),up(P[b],z-e),up(P[b],z),up(P[a],z)],mix(q,R,.6))
    o+=poly([up(p,h) for p in P],R)
    o+=poly([(x,y-h+r*.015) for x,y in hx(X,Y,r*.9,k)],T)
    q=hx(X,Y-h,r,k); s=mix(T,C,.38)
    if 'nw' in shade: o+=poly([q[3],q[4],(q[4][0]+r*.24,q[4][1]+r*.42*k),(q[3][0]+r*.24,q[3][1]+r*.42*k)],s)
    if 'n' in shade: o+=poly([q[4],q[5],(q[5][0]+r*.1,q[5][1]+r*.4*k),(q[4][0]+r*.24,q[4][1]+r*.42*k)],s)
    if sel: o+=poly([up(p,h) for p in P],'none','#ffffff',max(2,r*.09))
    return o

# ---------- little toys (origin = where they stand)
MP='M0 -1C.14 -1 .2 -.9 .19 -.8C.19 -.72 .16 -.68 .13 -.65C.3 -.6 .5 -.51 .5 -.42C.5 -.33 .4 -.33 .24 -.34C.26 -.24 .38 -.1 .42 -.04C.44 0 .42 0 .4 0L.14 0C.1 0 .04 -.12 0 -.17C-.04 -.12 -.1 0 -.14 0L-.4 0C-.42 0 -.44 0 -.42 -.04C-.38 -.1 -.26 -.24 -.24 -.34C-.4 -.33 -.5 -.33 -.5 -.42C-.5 -.51 -.3 -.6 -.13 -.65C-.16 -.68 -.19 -.72 -.19 -.8C-.2 -.9 -.14 -1 0 -1Z'
def scale_path(d,s,dx=0,dy=0):
    import re; n=[0]
    def rep(m): v=float(m.group())*s+(dy if n[0]%2 else dx); n[0]+=1; return f(v)
    return re.sub(r'-?\d*\.?\d+',rep,d)
def meeple(X,Y,h,c,side=None,flat=False,outline=None):
    side=side or dark(c,.35,INK); o=''
    if not flat: o+=ell(X+h*.1,Y,h*.52,h*.14,INK,.22)+path(scale_path(MP,h,X+h*.12,Y-h*.02),side)+path(scale_path(MP,h,X+h*.06,Y-h*.01),side)
    return o+path(scale_path(MP,h,X,Y),c,outline,max(1,h*.06))
def P(fn,x,y,s,*a,**k): return g(fn(0,0,0,s,*a,**k),x=x,y=y)
def mesa(x,y,s=1,c='#3fae7c'):
    return g(path('M-28 0Q-22 -10 -18 -27Q0 -33 18 -27Q22 -10 28 0Q0 12 -28 0Z',c)+path('M6 5.6Q20 4 28 0Q22 -10 18 -27Q12 -29 5 -29.7Q8 -12 6 5.6Z',dark(c,.24))+path('M-18 -27Q0 -33 18 -27Q0 -21 -18 -27Z',light(c,.35))+path('M-9 -23V-10M-2 -22V-6',stroke=dark(c,.2),sw=1.6),x=x,y=y,s=s)
def elephant(x,y,s=1,c='#8fa3d6'):
    d=dark(c,.22); return g(ell(2,1,20,5,INK,.18)+rect(-12,-10,6,11,d,2)+rect(7,-10,6,11,d,2)+path('M-17 -16C-17 -29 14 -31 15 -16L14 -7Q0 -3 -15 -7Z',c)+rect(-16,-10,6,11,c,2)+rect(3,-10,6,11,c,2)+ell(-17,-21,9.5,9,c)+path('M-25 -20C-30 -14 -27 -7 -30 -3C-28 0 -24 -3 -23 -8C-22 -12 -19 -13 -18 -14Z',c)+ell(-11,-22,6.5,8,d)+ell(-20,-22,1.5,1.8,INK)+path('M15 -18Q20 -14 18 -9',stroke=d,sw=1.8),x=x,y=y,s=s)
def dino(x,y,s=1,c='#2fb98a'):
    d=dark(c,.25); return g(ell(0,1,19,5,INK,.18)+rect(2,-9,6,10,d,2)+path('M22 -3C15 -2 14 -17 2 -18C-4 -18 -6 -22 -6 -28L-6 -34C-6 -41 -20 -41 -21 -34C-22 -30 -18 -29 -14 -29C-15 -18 -14 -8 -7 -6C2 -4 14 0 22 -3Z',c)+rect(-6,-9,6,10,c,2)+path('M-2 -20L2 -25L5 -18L9 -21L11 -14Z','#ffffff')+ell(-13,-35,1.6,1.9,INK),x=x,y=y,s=s)
def karst(x,y,s=1,rock='#dfe6f7',top='#3fae7c'):
    return g(path('M-13 0C-17 -14 -14 -40 -4 -44C7 -47 14 -34 13 -20Q15 -8 12 0Q0 6 -13 0Z',rock)+path('M3 3Q9 2.6 12 0Q15 -8 13 -20C13 -34 8 -45 0 -44.6C6 -34 1 -14 3 3Z',dark(rock,.24,INK))+path('M-13 -28C-12 -40 -6 -47 1 -45C10 -43 13 -33 13 -24Q8 -30 5 -24Q1 -32 -3 -25Q-8 -31 -13 -28Z',top)+path('M4 -44C11 -40 13 -32 13 -24Q8 -30 5 -24Q7 -34 4 -44Z',dark(top,.22)),x=x,y=y,s=s)
def umbrella(x,y,s=1,c='#ff5c9a'):
    return g(path('M0 0L-2 -22',stroke='#ffffff',sw=2.4)+path('M-19 -17C-17 -32 13 -34 16 -20Q10 -22 5 -18Q-1 -21 -7 -17Q-13 -20 -19 -17Z',c)+path('M-2.5 -29C-8 -26 -8 -20 -7 -17Q-1 -21 5 -18C5 -24 2 -28 -2.5 -29Z','#ffffff'),x=x,y=y,s=s)
def bridge(x,y,s=1):
    o=''
    for i in (-1,0,1): o+=path(f'M{i*19-8.5} -11C{i*19-6} -25 {i*19+6} -25 {i*19+8.5} -11',stroke='#2a3978',sw=2.8)+path(f'M{i*19} -21V-11',stroke='#2a3978',sw=1.6)
    for i in (-29,-9.5,9.5,29): o+=rect(i-2.5,-10,5,12,'#e8ecfb',1)+rect(i+.5,-10,2,12,'#aab6e0')
    return g(ell(0,3,32,6,'#6fc3ff')+o+rect(-32,-12,64,4,'#2a3978',1)+rect(-14,-20,17,8,'#ffc52e',2)+rect(5,-20,10,8,'#22cf9d',2)+rect(-11,-18,4,3,'#fff',.6)+rect(-4,-18,4,3,'#fff',.6),x=x,y=y,s=s)
def terraces(x,y,s=1):
    o=''
    for i,c in enumerate(('#c5ee6e','#9bdc55','#74c746','#56b13e')): 
        rr=27-i*6.3; o+=path(f'M{f(-rr)} {f(-i*6)}V{f(-i*6+4)}A{f(rr)} {f(rr*.5)} 0 0 0 {f(rr)} {f(-i*6+4)}V{f(-i*6)}Z',dark(c,.28))+ell(0,-i*6,rr,rr*.5,c)
    return g(o,x=x,y=y,s=s)
def house(x,y,s=1,roof='#e4572e',wall='#ffffff'): return g(gable(-8,-6,0,16,12,8,roof,wall),x=x,y=y,s=s)
def longtail(x,y,s=1,c='#a5522b'):
    return g(ell(0,3,26,5,'#1a349f',.5)+path('M-26 -13Q-20 -2 -8 -1H18Q23 -2 25 -7Q22 6 12 6H-10Q-22 3 -26 -13Z',c)+path('M-24 -9Q-18 -1 -8 0H22Q23 -3 25 -7Q22 6 12 6H-10Q-20 4 -24 -9Z',dark(c,.25))+rect(-4,-14,20,3,'#ffc52e',1.5)+path('M-1 -11V-1M13 -11V-1',stroke='#fff',sw=1.6)+path('M-25 -12L-21 -5M-24 -14L-19 -7',stroke='#ff5c9a',sw=2.4),x=x,y=y,s=s)
def whale(x,y,s=1,c='#6fa8ff'):
    d='#4b82e8'; return g(ell(0,9,40,8,'#3f63e0')+path('M24 -12C32 -14 34 -24 30 -31C38 -30 41 -25 42 -21C46 -25 52 -27 57 -25C54 -16 46 -13 41 -11C37 -1 30 9 14 9L24 -12Z',d)+path('M-34 6C-38 -14 -22 -25 -4 -24C14 -23 24 -11 32 -4Q26 8 12 10Q-22 12 -34 6Z',c)+path('M-34 5Q-30 -1 -20 0Q-2 2 8 10Q-20 12 -34 6Z','#eaf1ff')+ell(-20,-8,2.4,2.8,INK)+path('M-15 -1Q-12 1 -9 -1',stroke=INK,sw=1.6)+path('M-6 5Q2 14 10 11Q8 4 2 2Z',d)+path('M-6 -28Q-7 -36 -14 -38M-5 -28Q-4 -37 3 -39',stroke='#cfe0ff',sw=3)+path('M-46 13Q-38 9 -30 13T-14 13T2 13T18 13T34 13T48 12',stroke='#7f9cf5',sw=2.4),x=x,y=y,s=s)
def fish(x,y,s=1,c='#ffc52e',flip=1):
    return f'<g transform="translate({f(x)} {f(y)}) scale({s*flip} {s})">'+path('M-13 0Q0 -12 13 0Q0 11 -13 0Z',c)+path('M10 0L21 -7Q18 0 21 7Z',dark(c,.18,'#d2571a'))+path('M-1 -5Q3 0 -1 5',stroke='#ffffff',sw=2)+ell(-7,-1.5,1.6,1.8,INK)+'</g>'
def waves(X,Y,s=1,c='#6381ea'): return g(path('M-13 0Q-8.5 -5 -4 0T5 0T14 0',stroke=c,sw=2.6),x=X,y=Y,s=s)

def landmark(n):
    """Toy on top of a tile of radius 34 px, origin at tile top centre."""
    S=ell(2,2,24,11,INK,.16)
    if n=='เชียงใหม่': return S+g(mountain(0,0,0,16,37,'#2fa37c'),x=-9,y=-6)+P(pine,-22,5,.5,'#1f8f6c')+P(chedi,11,4,.78)
    if n=='เชียงราย': return S+P(tree,-19,0,.7,'#169a72')+P(chedi,4,2,.78,'#ffffff','#e4eaff')+P(tree,21,6,.5,'#169a72')
    if n=='น่าน': return S+terraces(0,3,.92)+house(2,-15,.75)+P(pine,-17,-1,.42,'#1c7f55')
    if n=='เลย': return S+mesa(0,2,.92,'#1f9c78')+P(pine,-6,-22,.35,'#12705a')+P(pine,3,-22,.45,'#12705a')+cloud(17,-13,.36)
    if n=='ขอนแก่น': return P(tree,18,-4,.6,'#2fae6e')+dino(-2,4,.95)
    if n=='อุบลราชธานี': return S+P(tree,-18,-1,.6,'#0f8f6d')+house(3,2,1.15,'#ff7a45')+P(tree,22,5,.45,'#0f8f6d')
    if n=='เขาใหญ่': return P(tree,-14,-8,.72,'#2f9f5c')+P(tree,4,-11,.85,'#38b069')+P(tree,20,-5,.65,'#2f9f5c')+elephant(1,9,.72)
    if n=='อยุธยา': return S+P(chedi,-15,-3,.5,'#e0703c','#ffe6c4')+P(chedi,15,-1,.5,'#e0703c','#ffe6c4')+P(chedi,0,4,.74,'#ea7f48','#ffe6c4')
    if n=='กรุงเทพ': return S+g(building(-6,-6,0,12,12,24,'#7f9cff'),x=-9,y=-6)+g(building(-5,-5,0,11,11,33,'#4f6bea'),x=6,y=-6)+g(building(-5,-5,0,11,11,17,'#ff8a5c'),x=15,y=4)+g(building(-5,-5,0,10,10,13,'#ffffff','#7f9cff'),x=-10,y=7)
    if n=='กาญจนบุรี': return P(tree,-20,-7,.6,'#2fae6e')+P(tree,17,-9,.7,'#2fae6e')+bridge(0,5,.84)
    if n=='หัวหิน': return P(palm,-10,2,.85,'#1fa36d')+umbrella(12,5,.85,'#3a62f0')
    if n=='เกาะช้าง': return P(palm,-9,0,.8,'#1fa36d')+P(palm,8,-3,.65,'#1fa36d')+elephant(3,8,.55)
    if n=='กระบี่': return S+karst(-10,2,.82)+karst(11,0,.98)+karst(0,8,.45)
    if n=='ภูเก็ต': return P(palm,-14,4,.65,'#1fa36d')+P(lighthouse,7,3,.86,'#ff5a4e')
    return ''
def ghost(i):
    """Unpainted white toy for provinces not visited yet."""
    c,t='#e3e8fb','#c3cdef'
    return [P(pine,-6,-1,.5,c,t)+P(pine,7,3,.62,c,t),P(tree,0,2,.6,c,t),g(mountain(0,0,0,11,22,'#dde3f9','#ffffff'),x=0,y=0),house(0,2,.75,'#d5dcf6','#eef1fd'),P(tree,-8,0,.45,c,t)+P(tree,7,3,.55,c,t)][i%5]

def pinb(X,Y,k,s=1,label=None,side='t',ls=13,big=False):
    """Pin in group colour with a meeple in it; dark label tag on the given side."""
    c=COL[k][0]; o=ell(0,0,9*s,4*s,INK,.35)+g(path('M0 0C-4 -12 -17 -19 -17 -32A17 17 0 1 1 17 -32C17 -19 4 -12 0 0Z',c,'#ffffff',3)+path('M5 -48.3A17 17 0 0 1 17 -32C17 -19 4 -12 0 0C6 -16 12 -22 11 -33C10.4 -42 8 -46 5 -48.3Z',COL[k][3])+ell(0,-32,11,11,'#ffffff')+path(scale_path(MP,16,0,-24.4),COL[k][2]),s=s)
    if label:
        w=textw(label,ls)*1.04+18; h=ls*1.9; cy=-32*s
        x,y={'t':(-w/2,-51*s-h-4),'br':(-13*s,h*1.05),'b':(-w/2+ls,h*1.7),'l':(-20*s-w-1,cy-h/2),'r':(20*s+1,cy-h/2)}[side]
        o+=rect(x,y,w,h,INK,6,'#ffffff',1.5)+text(x+w/2,y+h/2+ls*.35,label,ls,'#ffffff',w=600,anchor='middle')
    return g(o,x=X,y=Y,id='pin '+(label or k))

# ---------- the board
RR=.47; LO0,LA0=96.6,5.1357  # grid origin that overlaps the real outline best
NECK=[(99.7,12.3),(99.5,11.6),(99.3,10.9),(99.0,10.2),(98.9,9.4)]  # the isthmus is thinner than a tile: keep it joined
def ll(i,j,r=RR): return LO0+i*1.5*r, LA0+(j+(i%2)/2)*1.7320508*r
def layout():
    """76 land tiles + Phuket = 77, one toy per province. Cells {(i,j):(lon,lat)} and place -> cell key."""
    grid={(i,j):ll(i,j) for i in range(0,16) for j in range(-1,22)}; near=lambda p:min(grid,key=lambda c:math.dist(grid[c],p)); cov={}
    for a in range(97*10,106*10):
        for b in range(54,206):
            if inside(a/10,b/10): c=near((a/10,b/10)); cov[c]=cov.get(c,0)+1
    keep=list(dict.fromkeys(near(p) for p in NECK)); keep+=[c for c in sorted(cov,key=lambda c:-cov[c]) if c not in keep]
    cells={c:grid[c] for c in keep[:76]}
    seen={keep[0]}; st=[keep[0]]
    while st:
        for q in nb(*st.pop()).values():
            if q in cells and q not in seen: seen.add(q); st.append(q)
    if len(seen)!=76: print('loose tiles',set(cells)-seen)
    at={}
    for n in PLACES:
        if n in ISL or n=='ปาย': continue
        k=min((c for c in cells if c not in at.values()),key=lambda c:math.dist(cells[c],PLACES[n])); at[n]=k
    at['อยุธยา']=nb(*at['กรุงเทพ'])['n']  # keep it north of Bangkok
    return cells,at
def nb(i,j): 
    d=i%2; return {'n':(i,j+1),'s':(i,j-1),'nw':(i-1,j+d),'sw':(i-1,j+d-1),'ne':(i+1,j+d),'se':(i+1,j+d-1)}
def board(W,H,x0,y0,s,k,h0,hl,sel='เชียงใหม่',pins={},ps=.7,ls=13,mini=1,selk=1.35):
    """Returns (svg, {place:(X, top Y)}). x0,y0 = screen position of lon 97.4 / lat 20.45."""
    cells,at=layout(); r=RR; R=r*s; pr=lambda lo,la:(x0+(lo-97.4)*s,y0+(20.45-la)*s*k); inv={v:n for n,v in at.items()}
    # sea: one outline path plus a lighter shallow ring round the coast
    d='';ring=set()
    for c in cells: ring|=set(nb(*c).values())
    ring-=set(cells); sh=''
    i0=int((-x0/s)/(1.5*r))-4; i1=int(((W-x0)/s)/(1.5*r))+5
    for i in range(i0,i1):
        for j in range(-30,60):
            lo,la=ll(i,j); X,Y=pr(lo,la)
            if -R<X<W+R and -R<Y<H+R and (i,j) not in cells:
                h=hx(X,Y,R*.94,k); q='M'+'L'.join(f'{f(a)} {f(b)}' for a,b in h)+'Z'
                if (i,j) in ring: sh+=q
                else: d+=q
    o=g(path(d,'#2a4bcd'),path(sh,'#3a60e2'),id='ทะเล')
    items=[]
    for c,(lo,la) in cells.items(): items.append((la,lo,inv.get(c),c))
    for n,(lo,la) in ISL.items(): items.append((la,lo,n,None))
    items.sort(key=lambda t:(-t[0],t[1]))
    hh=lambda n: hl*VIS[n][1] if n in VIS else h0
    o+=g(path(''.join('M'+'L'.join(f'{f(a)} {f(b)}' for a,b in hx(pr(lo,la)[0]+R*.2,pr(lo,la)[1]+R*.3,R*1.02,k))+'Z' for la,lo,n,c in items),'#18309a'),id='เงากระดาน')
    pos={}
    for idx,(la,lo,n,c) in enumerate(items):
        X,Y=pr(lo,la); rr=R*(.965 if c else .9); v=n in VIS; H1=hh(n); shd=[]
        if c:
            q=nb(*c)
            for side in ('nw','n'):
                m=inv.get(q[side])
                if m in VIS and hh(m)>H1+2: shd.append(side)
        t=tile(X,Y,rr,H1,VIS[n][0] if v else 'none',k,VIS[n][1] if v else 1,shd,sel=n==sel)
        if v: t+=g(landmark(n),x=X,y=Y-H1,s=round(R/34*mini,3)); pos[n]=(X,Y-H1)
        elif (c is None or (c[0]*7+c[1]*5)%5<3): t+=g(P(palm,0,2,.7,'#e3e8fb','#c3cdef') if c is None else ghost(c[0]*3+c[1]),x=X,y=Y-H1,s=round(R/34*mini,3))
        o+=g(t,id=('จังหวัด '+n) if n else f'tile {idx}')
    for n,(side,dx,dy) in sorted(pins.items(),key=lambda q:pos[q[0]][1]):
        X,Y=pos[n]; o+=pinb(X+dx*R,Y+dy*R,VIS[n][0],ps*(selk if n==sel else 1),n,side,ls)
    return o,pos

# ---------- UI pieces: white slabs with a thick bottom lip, like game pieces
def slab(x,y,w,h,r=14,fill='#ffffff',lip=LIP,d=6): return rect(x,y+d,w,h,lip,r)+rect(x,y,w,h,fill,r)
def button(x,y,w,h,s,size=16,fill=SEA,lip='#142a86',color='#ffffff',icon=True):
    tw=textw(s,size)+(26 if icon else 0); a=x+(w-tw)/2; cy=y+h/2
    return g(slab(x,y,w,h,12,fill,lip,5)+(path(f'M{f(a)} {f(cy)}H{f(a+14)}M{f(a+7)} {f(cy-7)}V{f(cy+7)}',stroke=color,sw=3) if icon else '')+text(a+(26 if icon else 0),cy+size*.36,s,size,color,w=700),id='ปุ่ม '+s)
def minitile(X,Y,r,c,h,n=1): return tile(X,Y+h*.5,r,h,c,.62,n)
def logo(X,Y,r): return tile(X-r*.62,Y+r*.62,r*.78,r*.4,'none',.62)+tile(X+r*.62,Y+r*.62,r*.78,r*.75,'solo',.62)+tile(X,Y+r*1.08,r*.78,r*1.15,'friends',.62)


AV=[('#f2c19a','#3a2a2a','#ff5c9a','#ffd9e6'),('#e0a679','#1f1a2e','#ffc52e','#fff0c4'),('#f6cfae','#7a4326','#22cf9d','#cff6e8'),('#d99a6c','#2c2430','#3a62f0','#d9e2ff')]
def avatars(X,Y,r,pre): return g(*[avatar(X+i*r*1.6,Y,r,*AV[i],id=f'{pre}{i}') for i in range(4)],id='เพื่อนร่วมทริป')
def toggle(x,y,c): return rect(x,y,46,26,COL[c][2],13)+ell(x+33,y+13,10,10,'#ffffff')

# ---------- illustrated "photos"
def photo(id,x,y,w,h,*items,r=10): return g(clip(id,rect(0,0,w,h,'#000',r),*items),x=x,y=y,id='ภาพ '+id)
def fogbank(y,w,c,a=9,n=5,ph=0):
    st=w/n; return path(f'M-40 {f(y+90)}V{f(y)}'+''.join(f'Q{f(-40+ph+i*st+st/2)} {f(y-a*(1.4 if i%2 else .8))} {f(-40+ph+(i+1)*st)} {f(y)}' for i in range(n+3))+f'V{f(y+90)}Z',c)
def ph_fog(id,x,y,w,h):
    u=h/100; return photo(id,x,y,w,h,lgrad(id+'s',[(0,'#5b6ff0'),(.45,'#ff9fb8'),(.8,'#ffd98a')]),rect(0,0,w,h,f'url(#{id}s)'),ell(w*.64,h*.45,17*u,17*u,'#fff4c8'),
      path(f'M0 {f(h*.62)}L{f(w*.16)} {f(h*.34)}L{f(w*.3)} {f(h*.56)}L{f(w*.45)} {f(h*.38)}L{f(w*.62)} {f(h*.62)}L{f(w*.84)} {f(h*.42)}L{w} {f(h*.58)}V{h}H0Z','#7d78d8'),fogbank(h*.62,w,'#ffe3e6',9*u,5),
      path(f'M0 {f(h*.8)}L{f(w*.2)} {f(h*.6)}L{f(w*.42)} {f(h*.82)}L{f(w*.78)} {f(h*.62)}L{w} {f(h*.8)}V{h}H0Z','#4a4fb4'),fogbank(h*.8,w,'#ffffff',10*u,4,-20),
      path(f'M0 {h}V{f(h*.93)}Q{f(w*.4)} {f(h*.84)} {w} {f(h*.95)}V{h}Z','#1f8f6c'),*[meeple(w*.3+i*15*u,h*.93+(i%2)*2*u,(23-(i%2)*3)*u,c) for i,c in enumerate(('#ffffff','#ffc52e','#3a62f0','#6ce6c3'))])
def ph_temple(id,x,y,w,h):
    u=h/80; return photo(id,x,y,w,h,rect(0,0,w,h,'#8ec5ff'),cloud(w*.17,h*.25,.5*u),cloud(w*.86,h*.36,.42*u),path(f'M0 {f(h*.74)}Q{f(w*.25)} {f(h*.4)} {f(w*.5)} {f(h*.66)}T{w} {f(h*.6)}V{h}H0Z','#2fa37c'),rect(0,h*.8,w,h*.2,'#ffe6c4'),P(pine,w*.16,h*.86,.95*u,'#1f8f6c'),P(pine,w*.84,h*.88,1.05*u,'#1f8f6c'),P(chedi,w*.5,h*.8,.95*u),meeple(w*.3,h*.95,13*u,'#ff5c9a'),meeple(w*.69,h*.96,13*u,'#22cf9d'))
def stall(x,y,s,c,goods='#ffc52e'):
    aw=''.join(path(f'M{-18+i*9} -26H{-9+i*9}L{f(-10.5+i*10.5)} -14A5.25 5 0 0 1 {-21+i*10.5} -14Z',c if i%2==0 else '#ffffff') for i in range(4))
    return g(ell(3,1,23,5,INK,.2)+rect(-17,-18,34,18,dark(c,.5,INK))+rect(-19,-9,38,10,'#ffffff',1.5)+rect(-19,-3,38,4,'#cfd8f7',1.5)+''.join(ell(-12+i*8,-10,3.4,3,q) for i,q in enumerate((goods,'#ff7a45','#22cf9d',goods)))+aw,x=x,y=y,s=s)
def ph_market(id,x,y,w,h):
    u=h/80; o=[rect(0,0,w,h,'#2a2468'),path(f'M0 {f(h*.12)}Q{f(w*.5)} {f(h*.42)} {w} {f(h*.08)}',stroke='#8f86e0',sw=1.5)]
    for i in range(7): t=(i+.5)/7; yy=h*((1-t)**2*.12+2*t*(1-t)*.42+t*t*.08); o.append(ell(w*t,yy+5*u,4.4*u,5*u,('#ffd35c','#ff8a5c','#ff7fb0')[i%3]))
    o+=[rect(0,h*.74,w,h*.26,'#4a3f9c'),stall(w*.2,h*.8,1.02*u,'#ff5c9a'),stall(w*.55,h*.78,1.02*u,'#22b48c'),stall(w*.89,h*.8,1.02*u,'#ff8a3c'),meeple(w*.36,h*.95,17*u,'#ffc52e'),meeple(w*.49,h*.97,17*u,'#ff8fba'),meeple(w*.74,h*.95,16*u,'#6ce6c3')]
    return photo(id,x,y,w,h,*o)

# ---------- screens
def desktop():
    x0,y0=610,56
    pins={'เชียงใหม่':('l',-.62,.05),'น่าน':('r',.66,-.02),'เลย':('r',.66,0),'อยุธยา':('l',-.62,-.02),'เขาใหญ่':('r',.7,0),'กรุงเทพ':('b',.45,.38),'เกาะช้าง':('r',.62,0),'กระบี่':('r',.68,0),'ภูเก็ต':('l',-.6,.05),'ขอนแก่น':('r',.72,.05)}
    m,pos=board(1280,800,x0,y0,77,.66,8,16,pins=pins,ps=.68)
    life=g(*[waves(a,b) for a,b in ((400,470),(560,540),(440,740),(590,770),(1230,520),(1000,640),(985,540),(1220,690),(470,560))],
        text(404,620,'ทะเลอันดามัน',15,'#c2d0ff',w=600),text(960,600,'อ่าวไทย',15,'#c2d0ff',w=600),
        whale(1130,600,1.1),longtail(500,672,1.25),meeple(494,666,20,'#ff5c9a'),meeple(508,667,20,'#ffc52e'),fish(566,612,.8),fish(588,626,.6,'#ff8fba'),fish(1062,706,.75,'#6ce6c3',-1),g(boat(0,0,0,.85,'#ff7a45'),x=912,y=668),id='ทะเลมีชีวิต')
    sky=g(cloud(1080,84,1),cloud(1156,112,.6),cloud(420,404,.8),id='เมฆ')
    b=rect(0,0,1280,800,SEA)+m+life+sky
    # left panel
    p=slab(24,24,320,746,16)+logo(66,48,16)+text(98,62,'Trip Tracker',24,INK,w=700)+text(98,86,'18 ทริป ใน 14 จาก 77 จังหวัด',14,MUTE)
    p+=text(44,134,'กลุ่มบนแผนที่',16,INK,w=700)
    for i,k in enumerate(GN):
        y=146+i*60; p+=g(rect(40,y,288,54,light(COL[k][0],.8),10),meeple(68,y+43,33,COL[k][0],COL[k][4]),text(96,y+33,GN[k],16,INK,w=600),text(262,y+33,f'{GC[k]} ทริป',14,INK,anchor='end'),toggle(272,y+14,k),id='ตัวกรอง '+GN[k])
    p+=text(44,364,'ทริปล่าสุด',16,INK,w=700)
    for i,(a,c,d) in enumerate((('เชียงใหม่','friends','หนาวแรกบนดอย · 12-15 ธ.ค. 2568'),('น่าน','solo','ก.ย. 2568'),('กระบี่','family','สงกรานต์ริมทะเล · เม.ย. 2568'),('เกาะช้าง','friends','มี.ค. 2568'),('เขาใหญ่','family','ม.ค. 2568'))):
        y=376+i*60; p+=g(rect(40,y,288,56,'#e6ecff',10) if i==0 else (path(f'M96 {y-2}H328',stroke=LINE,sw=1.5) if i>1 else ''),minitile(68,y+28,16,c,8*VIS[a][1]+(2 if VIS[a][1]==1 else 0),VIS[a][1]),text(98,y+25,a,16,INK,w=600),text(98,y+45,d,13,MUTE),id='ทริป '+a)
    p+=button(40,696,288,54,'เพิ่มทริป',18)
    b+=g(p,id='แผงซ้าย')
    # callout for the selected tile
    X,Y=pos['เชียงใหม่']; cx,cy,cw=376,96,206
    b+=g(path(f'M{cx+cw} {f(Y+20)}H{f(X-40)}',stroke=INK,sw=2.5,dash='1 6'),ell(X-39,Y+20,5,5,INK,stroke='#ffffff',sw=2),slab(cx,cy,cw,250),ph_fog('b_d_fog',cx+10,cy+10,cw-20,96),text(cx+14,cy+132,'หนาวแรกบนดอย',17,INK,w=700),text(cx+14,cy+154,'เชียงใหม่ · 12-15 ธ.ค. 2568',13,MUTE),
        avatars(cx+27,cy+180,12,'b_d_av'),rect(cx+10,cy+202,cw-20,38,'#e6ecff',9),text(cx+cw/2,cy+226,'เปิดบันทึกทริป',15,'#1c39ab',w=700,anchor='middle'),id='การ์ดเชียงใหม่')
    # map key and zoom
    kx=1004; b+=g(slab(kx,722,252,48,12),minitile(kx+28,744,14,'none',8),text(kx+50,751,'ยังไม่เคยไป',13,INK),minitile(kx+146,742,14,'family',16),text(kx+168,751,'1 ชั้น = 1 ทริป',13,INK),id='คำอธิบายสี')
    b+=g(slab(1208,24,48,96,12),path('M1220 72H1244',stroke=LINE,sw=1.5),path('M1225 48H1239M1232 41V55M1225 96H1239',stroke=INK,sw=2.8),id='ซูม')
    return b

def mobile_home():
    pins={'เชียงใหม่':('t',-.55,.05),'น่าน':('r',.6,0),'เลย':('r',.6,0),'เขาใหญ่':('r',.6,0),'กรุงเทพ':('b',.45,.38),'เกาะช้าง':('r',.6,0),'กระบี่':('r',.6,0),'ภูเก็ต':('br',-.5,.15)}
    m,pos=board(390,844,9,190,45,.77,5,10,pins=pins,ps=.55,ls=13,mini=1.12,selk=1.15)
    b=rect(0,0,390,844,SEA)+m
    b+=g(whale(300,560,.85),longtail(52,480,.8),meeple(48,476,14,'#ff5c9a'),meeple(58,477,14,'#ffc52e'),fish(330,640,.65),fish(30,404,.6,'#ff8fba',-1),g(boat(0,0,0,.6,'#ff7a45'),x=214,y=590),*[waves(x,y,.75) for x,y in ((30,532),(248,630),(350,494),(28,440))],cloud(330,196,.6),id='ทะเลมีชีวิต')
    b+=statusbar('#ffffff')+text(20,80,'Trip Tracker',22,'#ffffff',w=700)+text(370,79,'14 จาก 77 จังหวัด',14,'#ffffff',w=600,anchor='end')
    x=12
    for k,w in (('friends',122),('family',122),('solo',110)):
        b+=g(slab(x,96,w,44,12,COL[k][0],COL[k][4],4),meeple(x+19,129,21,'#ffffff',COL[k][4]),text(x+33,123,GN[k],14,INK,w=600),text(x+w-11,123,str(GC[k]),14,INK,w=700,anchor='end'),id='ตัวกรอง '+GN[k]); x+=w+6
    y=692
    b+=g(rect(0,y,390,180,'#ffffff',20),rect(173,y+9,44,5,'#b9c4ee',2.5),minitile(40,y+45,18,'friends',24,3),text(72,y+42,'หนาวแรกบนดอย',17,INK,w=700),text(72,y+62,'เชียงใหม่ · 12-15 ธ.ค. 2568',14,MUTE),avatars(287,y+46,13,'b_m_av'),button(16,y+78,358,48,'เพิ่มทริป',17),homebar(INK),id='แผ่นล่าง')
    return b

def num(X,Y,n,r=13): return g(poly(hx(0,3,r+3,.92),COL['friends'][4])+poly(hx(0,0,r+3,.92),'#ffffff')+text(0,r*.42,str(n),r*1.25,INK,w=700,anchor='middle'),x=X,y=Y,id=f'จุดแวะ {n}')
def tentp(x,y,s,c): return P(tent,x,y,s,c)
def mobile_trip():
    r,k=138,.68; cx,cy=195,272; H=56; low=[]; dx,dy=1.5*r,1.7320508*r*k; o=''
    o+=path(''.join('M'+'L'.join(f'{f(a)} {f(b)}' for a,b in hx(cx+i*dx,cy+(j+(i%2)/2)*dy,r*.95,k))+'Z' for i in (-1,0,1) for j in (-3,-2,-1,0,1)),'#2a4bcd')
    T=lambda i,j,h,c,toys,**q:g(tile(cx+i*dx,cy+(j-(abs(i)%2)/2)*dy,r*.965,h,c,k,**q)+g(toys,x=cx+i*dx,y=cy+(j-(abs(i)%2)/2)*dy-h),id=f'ตัวต่อ {i},{j}')
    w=('#e3e8fb','#c3cdef')
    o+=T(0,-1,20,'none',g(mountain(0,0,0,30,56,'#dde3f9'),x=-42,y=2)+P(pine,30,-14,1.4,*w)+P(pine,56,2,1.7,*w))
    o+=T(-1,0,20,'none',P(pine,30,-24,1.6,*w)+P(pine,56,-6,2,*w)+g(house(0,0,1.9,'#d5dcf6','#eef1fd'),x=44,y=30))
    o+=T(1,0,38,'solo',P(tree,-86,-8,1.1,'#169a72')+P(chedi,-52,22,1.2,'#ffffff','#e4eaff'))
    o+=T(0,0,H,'friends','',layers=3)
    for i,j,q in ((-1,1,0),(1,1,1),(0,1,2)): low.append((i,j,q))
    y=cy-H  # top centre of the hero tile
    t=ell(cx+4,y+6,104,48,COL['friends'][3],.28)
    # dotted walk between the three stops
    walk=path(f'M{cx-36} {y+17}C{cx-16} {y+26} {cx+10} {y-6} {cx+52} {y+6}S{cx+60} {y+44} {cx+8} {y+46}',stroke='#ffffff',sw=5,dash='1 10')
    t+=g(mountain(0,0,0,42,88,'#2fa37c'),x=cx-52,y=y-16)+g(mountain(0,0,0,26,50,'#45b98c',None),x=cx+2,y=y-26)
    t+=P(chedi,cx-56,y+3,1.12)
    for a,b,s in ((-108,0,.95),(-94,14,1.15),(-14,-14,.8)): t+=P(pine,cx+a,y+b,s,'#1f8f6c')
    t+=g(terraces(0,0,1.75),x=cx+62,y=y-14)+tentp(cx+50,y-46,.62,'#ffc52e')+tentp(cx+82,y-24,.6,'#ff7a45')+P(pine,cx+34,y-26,.6,'#1c7f55')
    t+=cloud(cx+104,y-10,.6)+cloud(cx+22,y-8,.5,op=.95)
    t+=walk+stall(cx-32,y+46,1.05,'#ffb01f')+stall(cx+14,y+54,1.05,'#ff7a45')+stall(cx+60,y+44,1.05,'#22b48c')
    t+=''.join(meeple(cx+a,y+b,h,c,sd) for a,b,h,c,sd in ((-76,34,25,'#ffffff','#a9b5e2'),(-60,42,25,'#ffc52e','#b96f06'),(84,30,24,'#6ce6c3','#087a6b'),(-9,72,25,'#3a62f0','#1c39ab')))
    t+=P(pine,cx+112,y+18,.85,'#1f8f6c')
    t+=num(cx-92,y-36,1)+num(cx+102,y-52,2)+num(cx+14,y+4,3)
    o+=g(t,id='เชียงใหม่ระยะใกล้')
    for i,j,q in low: o+=T(i,j,20,'none',P(tree,(-1,1,0)[q]*-50,-60 if q==2 else -52,1.3,*w) if q!=2 else '')
    b=rect(0,0,390,844,SEA)+clip('b_t_top',rect(0,0,390,412,'#000'),o)+statusbar('#ffffff')
    b+=g(slab(16,56,44,44,12,d=4),path('M42 70L33 78L42 86',stroke=INK,sw=3),id='ย้อนกลับ')+g(slab(330,56,44,44,12,d=4),*[ell(342+i*10,78,2.6,2.6,INK) for i in range(3)],id='เพิ่มเติม')
    y=384
    b+=rect(0,y,390,480,'#ffffff',20)
    b+=text(20,y+42,'หนาวแรกบนดอย',26,INK,w=700)+text(20,y+68,'เชียงใหม่ · 12-15 ธ.ค. 2568',15,MUTE)
    b+=g(rect(20,y+82,112,32,light(COL['friends'][0],.8),8),meeple(37,y+107,19,COL['friends'][0],COL['friends'][4]),text(53,y+103,'แก๊งเพื่อน',14,INK,w=600),id='กลุ่ม')+avatars(286,y+98,14,'b_t_av')
    b+=lines(20,y+142,['ตื่นตีห้าไปดูทะเลหมอก หนาวจนมือชา','แต่คุ้มมาก'],16,1.5,fill=INK)
    py=y+184; b+=ph_fog('b_t_fog',20,py,214,164)+ph_temple('b_t_temple',242,py,128,78)+ph_market('b_t_market',242,py+86,128,78)
    ty=py+190; b+=path(f'M66 {ty+4}H324',stroke='#c5cff3',sw=4,dash='1 10')
    for i,n in enumerate(('ดอยสุเทพ','ม่อนแจ่ม','ถนนคนเดิน')):
        X=66+i*129; b+=g(tile(X,ty+14,20,12,'friends',.66),text(X,ty+7,str(i+1),15,INK,w=700,anchor='middle'),text(X,ty+46,n,14,INK,w=600,anchor='middle'),id='จุดแวะ '+n)
    return b+homebar(INK)

def motion():
    r,k=54,.6; dx,dy=1.5*r,1.7320508*r*k; cy=168; b=rect(0,0,1280,340,SEA); d=''
    for i in range(-1,17):
        for j in range(-1,8): d+='M'+'L'.join(f'{f(a)} {f(c)}' for a,c in hx(-1*dx+160+i*dx-2*dx*0,cy+(j-3+(i%2)/2)*dy,r*.95,k))+'Z'
    b+=g(path(d,'#2a4bcd'),id='ทะเล')
    # neighbour order: n, nw, ne, sw, se, s ; heights per frame
    off=((0,-1),(-1,-.5),(1,-.5),(-1,.5),(1,.5),(0,1)); base=16
    fr=[(base,'none',(0,)*6),(5,'none',(3,5,4,5,4,3)),(62,'solo',(12,20,5,1,16,-8)),(30,'solo',(0,0,3,0,0,0))]
    toy=lambda q:g(ghost(q),s=1.45)
    for n,(H,c,dz) in enumerate(fr):
        cx=160+n*320; o=''
        o+=path(''.join('M'+'L'.join(f'{f(a)} {f(e)}' for a,e in hx(cx+p*dx+10,cy+q*dy+13,r*1.02,k))+'Z' for p,q in off+((0,0),)),'#18309a')
        def ntile(m): p,q=off[m]; z=base+dz[m]; return tile(cx+p*dx,cy+q*dy,r*.965,z,'none',k)+g(toy((3,1,0,4,2,0)[m]) if m else '',x=cx+p*dx,y=cy+q*dy-z)
        for m in (0,1,2): o+=ntile(m)
        sq=1 if n!=1 else 1.05
        o+=tile(cx,cy,r*.965*sq*(.93 if n==2 else 1),H,c,k,layers=1); top=cy-H
        for m in (3,4,5): o+=ntile(m) 
        if n==0:
            for z,a in ((84,.18),(64,.35)): o+=g(meeple(cx-(z-40)*.55,top-z+8,34,'#22cf9d',flat=True),op=a)
            o+=ell(cx,top,16,7,INK,.18)+meeple(cx,top-36,36,'#22cf9d','#087a6b')[len(ell(cx+3.6,top-36,18.72,5.04,INK,.22)):]
            o+=path(f'M{cx-9} {top-16}V{top-7}M{cx+9} {top-16}V{top-7}M{cx} {top-19}V{top-10}',stroke='#8f9dd2',sw=2.6)
        if n==1:
            o+=ell(cx,top,36,16,'#b9c4ec')+ell(cx,top,27,12,'#dfe5fa')+f'<g transform="translate({cx} {top+3}) scale(1.32 .72)">'+meeple(0,0,36,'#22cf9d','#087a6b')+'</g>'
            for a in (-1,1): o+=path(f'M{cx+a*34} {top-10}L{cx+a*46} {top-19}M{cx+a*37} {top-1}L{cx+a*51} {top-3}M{cx+a*24} {top-20}L{cx+a*31} {top-31}',stroke=INK,sw=2.8)
        if n==2:
            o+=f'<g transform="translate({cx} {top-30}) scale(.84 1.22)">'+path(scale_path(MP,36,4,-1),'#087a6b')+path(scale_path(MP,36),'#22cf9d')+'</g>'
            o+=path(''.join(f'M{cx+a} {top+e}V{top+e+22}' for a,e in ((-62,6),(-70,18),(62,6),(70,18))),stroke='#087a6b',sw=3)
            for a,e,q,w in ((-66,-30,'#ffc52e',20),(62,-36,'#ff5c9a',50),(-50,-62,'#6ce6c3',70),(50,-66,'#ffc52e',10),(-34,-84,'#ff5c9a',35),(78,-10,'#6ce6c3',0)): o+=g(rect(-4,-3,8,6,q,1),x=cx+a,y=top+e,rot=w)
        if n==3:
            o+=g(landmark('น่าน'),x=cx,y=top+1,s=1.62)
            for a,e,q,w in ((-60,-40,'#ffc52e',20),(-46,-66,'#ff5c9a',50),(-74,-14,'#6ce6c3',70)): o+=g(rect(-3.5,-2.5,7,5,q,1),x=cx+a,y=top+e,rot=w)
            px,py=cx+33,top+12
            o+=path(f'M{px-9} {py-54}V{py-70}M{px} {py-57}V{py-78}M{px+9} {py-54}V{py-70}',stroke='#22cf9d',sw=3)+ell(px,py,16,7,'none',stroke='#ffffff',sw=2.2)+pinb(px,py,'solo',.92,'น่าน','r',15)
        b+=g(o,id=f'เฟรม {n+1}')
        if n<3: X=cx+160; b+=path(f'M{X-6} 150L{X+4} 160L{X-6} 170',stroke='#ffffff',sw=4)
    b+=rect(0,270,1280,70,'#ffffff')+path('M160 270H1120',stroke=LIP,sw=4)
    for n,(t,c) in enumerate((('0.0 วิ','หมากกระโดดลงจังหวัดใหม่'),('0.2 วิ','ตัวต่อยุบรับน้ำหนัก'),('0.4 วิ','เด้งขึ้นเป็นสีของกลุ่ม'),('0.8 วิ','แลนด์มาร์กโผล่ หมุดปักลง'))):
        X=160+n*320; b+=g(ell(X,270,7,7,INK,stroke='#ffffff',sw=3),text(X,298,t,14,MUTE,w=600,anchor='middle'),text(X,323,c,17,INK,w=700,anchor='middle'),id='คำบรรยาย '+t)
    return b

SCREENS={'desktop':(1280,800,desktop()),'mobile_home':(390,844,mobile_home()),'mobile_trip':(390,844,mobile_trip()),'motion':(1280,340,motion())}
if __name__=='__main__': preview(SCREENS,'b')
