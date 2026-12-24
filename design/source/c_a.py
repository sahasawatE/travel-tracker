"""Concept A: เกาะของเรา. One floating island per travel group; every trip adds a landmark.
Layout inside an island is in screen px relative to the island centre, so depth order is simply Y."""
from lib import *
import random
INK='#0f3a4a'; INKD='#082a36'; MUTE='#3d6472'; CORAL='#ff7a5f'; CORALD='#d94a30'
GC={'f':'#ff6b4f','a':'#ffb727','s':'#2f9fd0'}
GRASS,SAND='#7cc56b','#f7dc9b'
M='Mali'
def T(x,y,s,size=16,c=INK,w=500,a='start',op=None): return text(x,y,s,size,c,M,w,a,op)
def tw(s,size): return textw(s,size)*1.2  # Mali runs wide
sin,cos,rad,pi=math.sin,math.cos,math.radians,math.pi

# ---------- terrain
def blob(rx,ry,seed,n=80,wob=.05):
    R=random.Random(seed); H=[(k,R.uniform(.4,1)*wob/(k-1)**.6,R.uniform(0,6.28)) for k in (2,3,4,5)]
    return [(rx*k*cos(t),ry*k*sin(t)) for t in (2*pi*i/n for i in range(n)) for k in [1+sum(a*sin(h*t+p) for h,a,p in H)]]
def sc(P,kx,ky=None,dy=0): ky=ky or kx; return [(x*kx,y*ky+dy) for x,y in P]
def smooth(P,fill,op=None):
    n=len(P); m=[((P[i][0]+P[(i+1)%n][0])/2,(P[i][1]+P[(i+1)%n][1])/2) for i in range(n)]
    return path(f'M{f(m[-1][0])} {f(m[-1][1])}'+''.join(f'Q{f(P[i][0])} {f(P[i][1])} {f(m[i][0])} {f(m[i][1])}' for i in range(n))+'Z',fill,op=op)
def slab(P,h,top,l,r,ov=()):
    """Extruded blob; P is the top edge. ov: (polygon,colour) recolours the wall where that ground shape reaches the rim."""
    o=[]; n=len(P)
    for i in range(n):
        a,b=P[i],P[(i+1)%n]; dx,dy=b[0]-a[0],b[1]-a[1]
        if dx<0:
            t=.5+.5*dy/math.hypot(dx,dy); L,Rr=l,r
            for Z,c in ov:
                if inside((a[0]+b[0])*.49,(a[1]+b[1])*.49,Z): L,Rr=dark(c,.1,'#7a4a20'),dark(c,.3,'#7a4a20')
            c=mix(L,Rr,t); o.append(poly([a,b,(b[0],b[1]+h),(a[0],a[1]+h)],c,c,.8))
    return ''.join(o)+smooth(P,top)
def rock(P,depth,seed):
    R=random.Random(seed); n=len(P); st=max(1,n//26); Q=P[::st]; m=len(Q); o=[]
    J=[R.uniform(-1,1) for _ in range(m*8)]
    for k,(s0,d0,s1,d1,c) in enumerate([(.5,.46,.13,1,'#7f5847'),(.78,.18,.56,.58,'#a1735a'),(.965,0,.84,.25,'#c1926f')]):
        for i in range(m):
            j=(i+1)%m
            if Q[j][0]>=Q[i][0]: continue
            def pt(q,s,d,z): return (Q[q][0]*(s+J[(q+z)%len(J)]*.03),Q[q][1]*(s+J[(q+z)%len(J)]*.03)+depth*(d+J[(q+z+7)%len(J)]*(.0 if z==0 else .045)))
            a,b=pt(i,s0,d0,0),pt(j,s0,d0,0); e,h=pt(j,s1,d1,k*m+m),pt(i,s1,d1,k*m+m)
            dx,dy=b[0]-a[0],b[1]-a[1]; t=.5+.5*dy/math.hypot(dx,dy)
            u=lambda v:mix(light(c,.12),dark(c,.4,'#3a2438'),max(0,min(1,t+v)))
            c1,c2=u(J[i]*.12),u(J[i+m]*.12+.09)
            o+=[poly([a,b,h],c1,c1,.8),poly([b,e,h],c2,c2,.8)]
    return ''.join(o)
def vine(x,y,l,seed,s=1):
    R=random.Random(seed); o=path(f'M{f(x)} {f(y)}q{f(4*s)} {f(l*.35)} {f(0)} {f(l*.6)}t{f(-3*s)} {f(l*.4)}',stroke='#4b8a4d',sw=1.8*s)
    for i in range(1,int(l/(7*s))):
        o+=ell(x+R.choice((-1,1))*3*s+1*s,y+i*7*s,3*s,2.2*s,R.choice(('#6dbb62','#549a52','#86cf74')))
    return o
def root(x,y,l,s=1): return path(f'M{f(x)} {f(y)}q{f(5*s)} {f(l*.4)} {f(-1*s)} {f(l*.65)}t{f(3*s)} {f(l*.35)}',stroke='#7b5545',sw=2*s)
def rim(P,x):
    """Front rim height at x."""
    return max(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]) for a,b in zip(P,P[1:]+P[:1]) if a[0]!=b[0] and min(a[0],b[0])<=x<=max(a[0],b[0]))
def fall(P,x,w,l,id):
    """Waterfall curtain from the rim down into cloud."""
    y=rim(P,x); yl,yr=rim(P,x-w/2)-5,rim(P,x+w/2)-5
    o=lgrad(id,[(0,'#58c3e4'),(.45,'#9ce0f0'),(1,'#f4fcfd')])+path(f'M{f(x-w/2)} {f(yl)}Q{f(x)} {f(y-1)} {f(x+w/2)} {f(yr)}C{f(x+w*.62)} {f(y+l*.3)} {f(x+w*.5)} {f(y+l*.7)} {f(x+w*.62)} {f(y+l)}H{f(x-w*.6)}C{f(x-w*.48)} {f(y+l*.7)} {f(x-w*.6)} {f(y+l*.3)} {f(x-w/2)} {f(yl)}Z',f'url(#{id})')
    for i,(k,a,b) in enumerate(((-.32,.04,.45),(-.12,.2,.75),(.1,.02,.5),(.3,.25,.85),(-.3,.6,.9))): o+=path(f'M{f(x+w*k)} {f(y+l*a+3)}V{f(y+l*b)}',stroke='#ffffff',sw=max(1.2,w*.07),op=.75)
    return g(o,id='waterfall')
def P(X,Y,s,*it,id=None,sw=0):
    """A prop standing at X,Y. sw is the shadow half width. Light comes from the upper left."""
    return (Y,g(*it,x=X,y=Y,s=s,id=id),ell(X+sw*.5,Y+sw*.06,sw*1.2,sw*.5,'#1b5a45',.24) if sw else '')
def tufts(rx,ry,seed,n,avoid=lambda x,y:False):
    R=random.Random(seed); o=''
    for _ in range(n):
        t,k=R.uniform(0,6.28),R.uniform(.1,.9)**.5; x,y=rx*k*cos(t),ry*k*sin(t)
        if avoid(x,y): continue
        q=R.random()
        if q<.6: o+=path(f'M{f(x-3)} {f(y-4)}L{f(x-1)} {f(y)}L{f(x)} {f(y-5.5)}L{f(x+1)} {f(y)}L{f(x+3.4)} {f(y-3.5)}',stroke='#5aa653',sw=1.3)
        else: c=R.choice(('#ffffff','#ffe06b','#ff9fb0')); o+=ell(x,y,1.9,1.5,c)+ell(x+5,y+2,1.6,1.3,c)
    return o
def island(rx,ry,depth,seed,cid,ground='',items=(),falls='',ov=(),vines=(),roots=(),th=1,wob=.05,grass=GRASS):
    G=blob(rx,ry,seed,wob=wob); S=sc(G,1.045,1.055,9*th); R=random.Random(seed+5)
    o=g(''.join(root(x,y,l,th) for x,y,l in roots),rock(sc(S,1,1,7*th),depth,seed),id='rock')
    o+=g(slab(S,9*th,SAND,'#efc97c','#c99a63'),id='sand rim')
    o+=g(slab(G,9*th,grass,'#69b25c','#3f8757',ov),id='grass')
    pat=''
    for _ in range(9):
        t,k=R.uniform(0,6.28),R.uniform(.2,.95); pat+=smooth(sc(blob(rx*R.uniform(.14,.3),ry*R.uniform(.14,.3),R.random(),20,.12),1),light(grass,.13) if R.random()<.55 else dark(grass,.07,'#1b5a45')).replace('<path',f'<path transform="translate({f(rx*k*cos(t))} {f(ry*k*sin(t))})"',1)
    n=len(G); d='M'+'L'.join(f'{f(x)} {f(y)}' for x,y in G)+'Z'
    its=sorted(items,key=lambda i:i[0])
    o+=clip(cid,path(d,'#000'),g(smooth(sc(G,.97,.96),light(grass,.07)),pat,ground,id='ground'),g(*[i[2] for i in its],id='shadows'))
    o+=''.join(vine(x,y,l,int(x)+99,th) for x,y,l in vines)+falls
    return o+g(*[i[1] for i in its],id='landmarks')
def edge(rx,ry,seed,deg,wob=.05): return blob(rx,ry,seed,wob=wob)[round(deg/360*80)%80]
def river(d,w): return path(d,stroke='#ecd08d',sw=w+7)+path(d,stroke='#4fb8dc',sw=w)+path(d,stroke='#7fd6ec',sw=w*.55)+path(d,stroke='#e6fafd',sw=1.6,dash='10 26')
def trail(d,w=9): return path(d,stroke='#e8cf8f',sw=w+2)+path(d,stroke='#f7e3ae',sw=w-1)

# ---------- sky
def cl(X,Y,w,seed=1,s=1,op=1,shade='#c9e8f0',c='#ffffff',id='cloud'):
    """Two-tone toy cloud, w wide at scale 1."""
    R=random.Random(seed); n=max(4,int(w/20)); B=[]
    for i in range(n):
        t=(i+.5)/n; h=sin(pi*t)**.6; B.append((w*(t-.5),-h*w*.09*R.uniform(.5,1.3),max(9,(8+h*w*.12)*R.uniform(.85,1.15))))
    a=''.join(ell(x+2,y+r*.34,r*1.03,r*.9,shade) for x,y,r in B); b=''.join(ell(x,y,r,r*.84,c) for x,y,r in B)
    return g(a,b,x=X,y=Y,s=s,op=op if op!=1 else None,id=id)
def sky(w,h,id,stops=((0,'#7fd3e6'),(.62,'#c3ecf1'),(1,'#e6f8f2'))): return lgrad(id,stops)+rect(0,0,w,h,f'url(#{id})')
def rays(x,y,r=60): return ell(x,y,r*1.9,None,'#ffffff',.14)+ell(x,y,r*1.35,None,'#ffffff',.2)+ell(x,y,r*.8,None,'#fff3bf')+ell(x,y,r*.62,None,'#ffe07a')
def bird(x,y,s=1): return path(f'M{f(x-7*s)} {f(y-2*s)}q{f(4*s)} {f(-4*s)} {f(7*s)} {f(2*s)}q{f(3*s)} {f(-6*s)} {f(7*s)} {f(-2*s)}',stroke='#ffffff',sw=2*s)
def far(x,y,s,seed):
    return g(rock(blob(40,13,seed),44,seed),smooth(blob(41,14,seed),'#8bcf9a'),pine(-14,2,0,.9),tree(12,-4,0,.9),x=x,y=y,s=s,id='far island',op=.42)
def plane(s=1,rot=0,x=0,y=0):
    return g(poly([(-4,-3),(-20,-22),(-12,-22),(8,-4)],'#d7e6ee'),path('M-32 -2Q-34 -8 -26 -8H14Q30 -7 32 0Q30 7 14 8H-20Q-30 6 -32 -2Z','#ffffff'),path('M-31 1Q-28 6 -20 8H14Q30 7 32 0Q20 4 -31 1Z','#cfe1ea'),
      poly([(-30,-5),(-40,-20),(-32,-20),(-20,-7)],CORAL),poly([(-2,3),(-22,24),(-12,24),(12,4)],'#eef6f9',),poly([(-2,3),(-22,24),(-18,24),(3,3)],'#c4d9e4'),
      path('M20 -5Q26 -4 28 -1H19Z',INK),*[ell(k,-2,1.7,None,'#5aa9c6') for k in (-14,-7,0,7)],x=x,y=y,s=s,rot=rot,id='plane')
def balloon(c='#ff6b4f',c2='#ffd86b'):
    r=24; o=path('M-7 24L-4 36M7 24L4 36',stroke='#7a5a44',sw=1.2)+path(f'M-24 -2A24 24 0 1 1 24 -2C24 12 10 20 6 27H-6C-10 20 -24 12 -24 -2Z',c)
    o+=path('M-15 -2C-15 -34 15 -34 15 -2C15 12 7 20 4 27H-4C-7 20 -15 12 -15 -2Z',c2)+path('M-5 -2C-5 -34 5 -34 5 -2C5 12 3 20 2 27H-2C-3 20 -5 12 -5 -2Z',c)
    o+=path('M24 -2A24 24 0 0 0 8 -24.6C16 -14 16 8 6 27C10 20 24 12 24 -2Z','#8a2a3a',op=.2)+ell(-12,-13,4,6,'#ffffff',.45)
    return o+rect(-6,35,12,9,'#b9824f',2)+rect(-6,35,12,3,'#d9a56e',1.5)

# ---------- landmarks (origin on the ground)
def peak(r,h,seed=1,c='#79b487',c2='#93a9a4',snow=True,lean=0,wx=1.2247,wy=.7071):
    """Faceted low-poly mountain."""
    R=random.Random(seed); A=[-8,22,55,88,122,155,188]; ax=lean*r; C=[]
    for a in A:
        t=rad(a); j=R.uniform(.92,1.07); b=(r*wx*cos(t)*j,r*wy*sin(t)*j)
        def lv(z,k): k*=R.uniform(.9,1.12); return (b[0]*k+ax*z,b[1]*k-h*z)
        C.append((b,lv(.42+R.uniform(-.04,.04),.62),lv(.7+R.uniform(-.07,.05),.32)))
    top=(ax,-h); o=''
    for i in (0,5,1,4,2,3):
        a,b=C[i],C[i+1]; t=1-(A[i]+A[i+1])/2/180; J=[R.uniform(-.09,.09) for _ in range(6)]
        def sh(c0,v): return mix(light(c0,.2),dark(c0,.42,'#1e3f55'),max(0,min(1,t+v)))
        sn=lambda v: mix('#ffffff','#a9cbe0',max(0,min(1,(t-.35)*1.5+v))) if snow else sh(c2,v)
        for pts,col in (([a[0],b[0],a[1]],sh(c,J[0])),([b[0],b[1],a[1]],sh(c,J[1]+.08)),([a[1],b[1],a[2]],sh(c2,J[2])),([b[1],b[2],a[2]],sh(c2,J[3]+.08)),([a[2],b[2],top],sn(J[4]))): o+=poly(pts,col,col,.7)
    return o
def lathe(prof,s=1):
    """Round solid. prof: (r,z,colour) from bottom to top; each entry's colour paints the wall up to the next."""
    o=''
    for (r0,z0,c),(r1,z1,_) in zip(prof,prof[1:]):
        def pt(r,z,t): return (r*1.2247*cos(rad(t))*s,(r*.7071*sin(rad(t))-z)*s)
        def band(a,b,col): n=8; return poly([pt(r0,z0,a+(b-a)*i/n) for i in range(n+1)]+[pt(r1,z1,b+(a-b)*i/n) for i in range(n+1)],col)
        if z1>z0: o+=band(0,180,c)+band(0,62,dark(c,.2,'#5a2a2a'))+band(118,142,light(c,.42))
        o+=ell(0,-z1*s,r1*1.2247*s,r1*.7071*s,light(c,.2))
    return o
def stupa(s=1,c='#f6bd3e',base='#fdfaf0'):
    b=lambda w,z,h: box(-w,-w,z,2*w,2*w,h,base,dark(base,.1,'#7a90a8'),dark(base,.27,'#5a6f8c'))
    o=b(16,0,4)+b(13.2,4,4)+b(10.6,8,3)
    o+=lathe([(9.6,11,c),(9.6,13.5,c),(8.4,13.5,c),(8.4,16,c),(7.4,16,c),(7.6,19,c),(7.2,23,c),(6,27,c),(4.2,30,c),(3.2,31.5,c),(3.4,31.5,c),(3.4,34,c),(2.6,34,c),(2.4,37,c),(2.7,37,c),(1.9,41,c),(2.1,41,c),(1.3,46,c),(1.5,46,c),(.8,52,c),(.3,60,c),(0,63,c)])
    o+=ell(0,-63,1.3,None,'#fff0b0')
    def par(x,y): X,Y=iso(x,y,4); return path(f'M{f(X)} {f(Y)}V{f(Y-15)}',stroke='#c98a2b',sw=.9)+''.join(path(f'M{f(X-k)} {f(Y-z)}Q{f(X)} {f(Y-z-3)} {f(X+k)} {f(Y-z)}Z',c) for k,z in ((3,9),(2.2,12),(1.4,15)))
    return g(par(-14,-14),o,par(14,-14),par(-14,14),par(14,14),s=s)
def wihan(c='#e2583e',s=1):
    """Lanna temple hall: stacked roofs."""
    o=box(-19,-12,0,38,24,3,'#fdfaf0')+gable(-16,-9,3,32,18,11,c,'#fff6e6',11,3)+gable(-10,-6,13.5,20,12,5,light(c,.06),'#ffe9c4',9,2.5)
    a,b=iso(13,0,28),iso(-13,0,28); o+=path(f'M{f(a[0])} {f(a[1])}q5 -1 6 -6',stroke='#f6bd3e',sw=1.8)+path(f'M{f(b[0])} {f(b[1])}q-2 -4 0 -8',stroke='#f6bd3e',sw=1.8)
    o+=''.join(poly([iso(x,9,5),iso(x+4,9,5),iso(x+4,9,11),iso(x,9,11)],'#b5673f') for x in (-12,-4,4,11))
    return g(o,s=s)
def person(shirt='#ff6b4f',hair='#33272b',skin='#f1bd93',pants='#2f5d7c',up=False,s=1,hat=None):
    o=path('M-2.2 -7V-.8M2.2 -7V-.8',stroke=pants,sw=3)+path('M-4.4 -6Q-5 -15 0 -15Q5 -15 4.4 -6Q0 -4.6 -4.4 -6Z',shirt)+path('M1.4 -5.2Q3 -9 1.6 -14.8Q5 -14 4.4 -6Z',dark(shirt,.2))
    o+=path('M-3.6 -12L-7.4 -18.5M3.6 -12L7.4 -18.5' if up else 'M-4 -12L-5.6 -7.4M4 -12L5.6 -7.4',stroke=skin,sw=2.1)
    o+=ell(0,-19,4.4,4.5,skin)+path('M-4.7 -18.4Q-5.4 -24.6 0 -24.5Q5.4 -24.6 4.7 -18.4Q3.4 -21.4 0 -21.6Q-3.4 -21.4 -4.7 -18.4Z',hair)
    o+=ell(-1.6,-18.6,.55,.75,INKD)+ell(1.6,-18.6,.55,.75,INKD)+path('M-1 -16.9Q0 -16 1 -16.9',stroke='#a8513e',sw=.7)
    if hat: o+=ell(0,-22.4,7,2,hat)+path('M-4 -22.6Q-3.6 -27 0 -27Q3.6 -27 4 -22.6Z',light(hat,.15))
    return g(o,s=s)
FR=[dict(shirt='#ff6b4f'),dict(shirt='#2f9fd0',hair='#6b3f2a',skin='#f7cda6',pants='#7a5a9c'),dict(shirt='#ffcf4d',hair='#241d22',skin='#d99b6c',pants='#3b7a5e'),dict(shirt='#f4f8fa',hair='#a8562f',skin='#f7cda6',pants='#d8574a')]
AV=[dict(shirt='#ff6b4f',bg='#ffd9cc'),dict(shirt='#2f9fd0',hair='#6b3f2a',skin='#f7cda6',bg='#cdeaf5'),dict(shirt='#ffcf4d',hair='#241d22',skin='#d99b6c',bg='#fff0c0'),dict(shirt='#7cc56b',hair='#a8562f',skin='#f7cda6',bg='#dff3d8')]
def avs(x,y,r,k,n=4): return ''.join(avatar(x+i*r*1.45,y,r,id=f'a_av_{k}{i}',**AV[i]) for i in range(n))
def elephant(s=1,c='#93a9ba'):
    d=dark(c,.18); o=''.join(rect(x,-9,5,9,k,2) for x,k in ((-9,d),(6,d),(-5,c),(10,c)))
    o+=path('M15 -17q4 3 2 9',stroke=d,sw=1.3)+ell(4,-15,13.5,9.5,None,c)+ell(8,-11,9,5,d,.45)+ell(-10,-19,8,7.6,c)
    o+=path('M-16 -18Q-21 -12 -18 -6Q-17 -3.4 -20.5 -3.6',stroke=c,sw=4)+path('M-13 -13Q-15 -9 -18 -10',stroke='#ffffff',sw=1.7)+ell(-4.4,-19,5,6.6,d)+ell(-4,-19,3.6,5,'#e5a9a2')+ell(-12.4,-20.5,1,1.2,INKD)
    return g(o.replace('fill="None"','fill="%s"'%c),path('M-1 -24Q5 -27 11 -23L10 -18Q5 -20 0 -18Z','#ff6b4f'),s=s)
def fire(s=1):
    return g(''.join(ell(9*cos(rad(a)),5*sin(rad(a)),2.6,2,'#b7bfc4' if a>180 else '#98a3aa') for a in range(0,360,45)),path('M-6 1L6 -3M-6 -3L6 1',stroke='#7a4e35',sw=2.6),path('M-5 -1C-7 -8 -1 -9 -1 -17C5 -12 7 -6 4.6 -1Q0 2 -5 -1Z','#ff8a3d'),path('M-2.4 -1C-3.4 -5 0 -6 .4 -10.5C3.4 -6.5 3.6 -3 2 -1Q0 .4 -2.4 -1Z','#ffe07a'),
      ell(3,-24,3,2.6,'#ffffff',.6),ell(7,-31,4,3.4,'#ffffff',.45),ell(4,-40,5,4,'#ffffff',.3),s=s)
def bush(s=1,c='#57a95c'): return g(ell(-5,-4,6,5,dark(c,.12)),ell(5,-4,6,5,dark(c,.2)),ell(0,-6,7,6.4,c),ell(-2,-9,2.4,1.5,light(c,.35)),s=s)
def stone(s=1): return g(poly([(-9,0),(-7,-7),(0,-10),(3,1)],'#c9d2d4'),poly([(0,-10),(8,-5),(9,1),(3,1)],'#93a3ab'),poly([(-7,-7),(0,-10),(8,-5),(1,-4)],'#dfe6e6'),s=s)
def face(x,y,z,w,h,c): return poly([iso(x,y,z),iso(x+w,y,z),iso(x+w,y,z+h),iso(x,y,z+h)],c)
def faceR(x,y,z,d,h,c): return poly([iso(x,y,z),iso(x,y+d,z),iso(x,y+d,z+h),iso(x,y,z+h)],c)
def shop(n=3):
    """Phuket old-town shophouses."""
    o=''; col=[('#ff9d8a','#d9573f'),('#ffd76e','#2f8f9c'),('#8fd3d8','#d9573f'),('#f7b7cf','#5b7fb5')]
    for i in range(n):
        x=-n*9+i*18; w,r=col[i%4]; h=26+(i%2)*5
        o+=gable(x,-11,0,18,22,h,r,w,8,0)+face(x+1.5,11,0,15,10,dark(w,.38))+face(x+6,11,0,5,8.5,'#6b4632')+face(x,11,11,18,1.6,'#ffffff')
        o+=''.join(face(x+3+k*7,11,16,4.6,7,'#ffffff')+face(x+3.8+k*7,11,16.6,3,5.4,'#4f8fa8') for k in (0,1))
    return o
def van(c='#38b2ac'):
    o=''.join(ell(*iso(x,8,2.5),3.4,4.2,INKD)+ell(*iso(x,8.3,2.5),1.5,1.9,'#dfe6e6') for x in (-9,9))
    return box(-16,-8,3,32,16,8,c)+box(-16,-8,11,32,16,8,'#ffffff')+''.join(face(x,8,12.5,6.5,5,'#5fb2cf') for x in (-13.5,-5,3.5))+faceR(16,-6,12,12,5.4,'#5fb2cf')+faceR(16,-6,6,3,2.4,'#ffe07a')+faceR(16,3,6,3,2.4,'#ffe07a')+box(-10,-5,19,18,10,3,'#ffb727')+o
def umbrella(c='#ff6b4f',s=1):
    o=path('M0 0V-20',stroke='#e9eef0',sw=1.8); n=8
    for i in range(n):
        a,b=pi*2*i/n,pi*2*(i+1)/n
        p=[(15*cos(a),-17+6*sin(a)),(15*cos(b),-17+6*sin(b))]; k=c if i%2 else '#ffffff'
        if sin((a+b)/2)>0 or 1: o+=poly([p[0],p[1],(0,-27)],dark(k,.14) if cos((a+b)/2)>.3 else k)
    return g(o,s=s)
def tea(rows=5,L=34,s=1,c='#3f9a58',flower=None):
    o=''
    for j in range(rows):
        y=(j-(rows-1)/2)*11; a,b=iso(-L,y),iso(L,y); d=lambda z:f'M{f(a[0])} {f(a[1]-z)}L{f(b[0])} {f(b[1]-z)}'
        o+=path(d(0),stroke='#8a6a4c',sw=9,op=.35)+path(d(3),stroke=dark(c,.22),sw=9,dash='.1 8.2')+path(d(5.5),stroke=c,sw=7.5,dash='.1 8.2')+path(d(7.6),stroke=flower or light(c,.28),sw=3,dash='.1 8.2')
    return g(o,s=s)
def bridge():
    """River Kwai style truss bridge along ground x."""
    def arc(y,c): return ''.join(path('M'+'L'.join(f'{f(X)} {f(Y)}' for X,Y in [iso(x0+24*k/10,y,9+13*sin(pi*k/10)) for k in range(11)]),stroke=c,sw=2.4)+''.join(path('M%s %sL%s %s'%tuple(f(v) for v in iso(x0+24*k,y,9)+iso(x0+24*k,y,9+13*sin(pi*k))),stroke=c,sw=1.4) for k in (.25,.5,.75)) for x0 in (-36,-12,12))
    return ''.join(box(x-3,-6,0,6,12,8,'#e6dccb') for x in (-12,12))+arc(-6,'#4d6472')+box(-40,-6,8,80,12,2.5,'#c79a6b')+path('M%s %sL%s %s'%tuple(f(v) for v in iso(-38,-2,11)+iso(38,-2,11)),stroke='#6d5140',sw=1.4)+path('M%s %sL%s %s'%tuple(f(v) for v in iso(-38,2,11)+iso(38,2,11)),stroke='#6d5140',sw=1.4)+arc(6,'#33505f')
def track(L=80):
    o=''.join(path('M%s %sL%s %s'%tuple(f(v) for v in iso(x,-6)+iso(x,6)),stroke='#8a6248',sw=3) for x in range(-L,L+1,9))
    return o+''.join(path('M%s %sL%s %s'%tuple(f(v) for v in iso(-L,y,1.5)+iso(L,y,1.5)),stroke='#eef4f5',sw=1.8) for y in (-3.6,3.6))
def train():
    def wheels(xs): return ''.join(ell(*iso(x,6.4,3),2.8,3.4,INKD)+ell(*iso(x,6.6,3),1.1,1.4,'#f7dc9b') for x in xs)
    o=''
    for i,c in enumerate(('#ffcf4d','#ff8a6e')):
        x=-52+i*26; o+=box(x,-6,3,23,12,14,c)+box(x-.5,-6.5,17,24,13,2,'#ffffff')+''.join(face(x+2.5+k*7,6,9,4.6,5,'#d6f2fa') for k in range(3))+wheels((x+5,x+18))
    o+=box(0,-6,3,11,12,18,'#2f9fd0')+box(-1,-7,21,13,14,2.4,'#ffffff')+face(2.5,6,12,6,6,'#d6f2fa')+box(11,-5,3,18,10,10,'#2f9fd0')+cyl(24,0,13,2.2,8,'#ffcf4d')+cyl(16,0,13,2.6,3,'#ff6b4f')+faceR(29,-2,8,4,3.6,'#ffe07a')+wheels((4,14,23))
    X,Y=iso(24,0,24); return o+ell(X-3,Y-6,4,3.6,'#ffffff',.95)+ell(X-11,Y-14,6,5,'#ffffff',.85)+ell(X-23,Y-21,8,6.4,'#ffffff',.65)
def hut(c='#c9824d',wall='#f3dcb4',s=1): return g(box(-13,-10,0,26,20,2.5,'#d9b98a'),gable(-11,-8,2.5,22,16,11,c,wall,11,3),face(-3,8,2.5,6,8.5,'#7a4e35'),face(-9,8,6,4,4,'#d6f2fa'),face(5,8,6,4,4,'#d6f2fa'),s=s)
def home(roof='#e2583e',wall='#ffffff',s=1): return g(gable(-15,-11,0,30,22,16,roof,wall,13,3),face(-3,11,0,7,11,'#8a5a3c'),face(-12,11,6,6,6,'#8fd8ee'),face(7,11,6,6,6,'#8fd8ee'),faceR(15,-4,6,8,6,'#5fa9c2'),box(4,-7,24,4,4,10,'#e9eef0'),s=s)
def cow(s=1): return g(''.join(rect(x,-6,2.4,6,'#d9dfe2',1) for x in (-6,-2.5,3,6)),ell(0,-9,9,5.4,'#ffffff'),ell(2,-10,3.4,2.8,'#5a4a4a'),ell(-9,-13,4,3.6,'#ffffff'),ell(-11.4,-12,2.2,1.9,'#f2b7ae'),ell(-8.6,-14,.7,.9,INKD),path('M-7 -16l3 -1.4',stroke='#5a4a4a',sw=2),s=s)
def mill(s=1): 
    o=lathe([(8,0,'#fdfaf0'),(5.4,28,'#fdfaf0'),(6,28,'#e2583e'),(0,37,'#e2583e')])
    return g(o,g(*[g(rect(-1,-19,2,19,'#8a6248'),rect(0,-19,6,13,'#ffffff',1,'#b9c9cf',.7),rot=a) for a in (20,110,200,290)],ell(0,0,2.2,None,'#ffb727'),x=-1,y=-25),s=s)
def dog(s=1,c='#e0a463'): return g(path('M-4 -4V0M4 -4V0',stroke=dark(c,.2),sw=2),ell(0,-5.4,6,3.4,c),ell(-6,-9,3.4,3.2,c),path('M6 -6q4 -2 3 -6',stroke=c,sw=1.8),ell(-4.6,-9.4,1.4,2.4,dark(c,.3)),ell(-7.4,-9.4,.6,.7,INKD),ell(-9,-8.2,1,.8,INKD),s=s)
def lamp(h=20): return path(f'M0 0V{-h}',stroke='#7a4e35',sw=1.8)+rect(-3,-h-3,6,8,'#ffe07a',2)+rect(-3.8,-h-4.4,7.6,2,'#e2583e',1)

# ---------- pins & UI
BOX={}
def mypin(X,Y,c,label=None,s=.62,ls=13,scr='',dy=0,dx=0,sel=False,air=False):
    o=g('' if air else ell(0,0,9,4,'#123',.28),path('M0 0C-4 -12 -17 -19 -17 -32A17 17 0 1 1 17 -32C17 -19 4 -12 0 0Z',c),path('M3 -48.7A17 17 0 0 1 17 -32C17 -19 4 -12 0 0C6 -16 12 -22 11 -33C10 -42 7 -46 3 -48.7Z',dark(c,.2)),ell(0,-32,7.4,None,'#ffffff'),ell(-7,-41,3.4,2.4,'#ffffff',.5),s=s)
    if label:
        h=ls*1.95; w=tw(label,ls)+ls*1.1; y=-51*s-h-1+dy; o+=rect(-w/2+dx,y+2.5,w,h,dark(c,.12),h/2)+rect(-w/2+dx,y,w,h,'#ffffff' if not sel else INK,h/2)+T(dx,y+h*.5+ls*.36,label,ls,INK if not sel else '#ffffff',600,'middle')
        if scr: BOX.setdefault(scr,[]).append((label,X-w/2+dx,Y+y,X+w/2+dx,Y+y+h+2))
    return g(o,x=X,y=Y,id='pin '+(label or 'trip'))
def btn(x,y,w,h,s,size=18,plus=True,id='add trip'):
    """Primary toy button with a physical lip."""
    W=tw(s,size)+(size*1.45 if plus else 0); a=x+(w-W)/2; m=y+h/2
    return g(rect(x+2,y+8,w-4,h,INKD,h/2,op=.16),rect(x,y+5,w,h,CORALD,h/2),rect(x,y,w,h,CORAL,h/2),rect(x+h*.36,y+4,w-h*.72,3.4,'#ffffff',1.7,op=.4),
      (path(f'M{f(a+size*.45)} {f(m-size*.42)}v{f(size*.84)}M{f(a+size*.03)} {f(m)}h{f(size*.84)}',stroke=INKD,sw=size*.17) if plus else ''),T(a+(size*1.45 if plus else 0),m+size*.35,s,size,INKD,700),id=id)
def round_(x,y,r,icon,id): return g(ell(x,y+3,r,None,'#a9d3df'),ell(x,y,r,None,'#ffffff'),icon,x=0,y=0,id=id)
def ic_search(x,y): return ell(x-2,y-2,7,None,'none',None,INK,2.4)+path(f'M{x+3.4} {y+3.4}L{x+9} {y+9}',stroke=INK,sw=2.6)
def ic_back(x,y): return path(f'M{x+4} {y-8}L{x-4} {y}L{x+4} {y+8}',stroke=INK,sw=2.8)
def ic_edit(x,y): return path(f'M{x-8} {y+8}L{x-6.5} {y+2.5}L{x+4} {y-8}L{x+8} {y-4}L{x-2.5} {y+6.5}Z',stroke=INK,sw=2.3)
def logo(x,y,s=1): return g(island(17,8,17,4,f'a_lg{int(x)}{int(y)}',th=.42),g(path('M0 0C-4 -12 -17 -19 -17 -32A17 17 0 1 1 17 -32C17 -19 4 -12 0 0Z',GC['f']),ell(0,-32,7.4,None,'#ffffff'),x=0,y=2,s=.5),x=x,y=y,s=s,id='logo')
def sign(cx,y,isl,name,cnt,c,big=False,av=None,scr=''):
    """Group switcher item: a board hung from the island by two ropes."""
    P,ix,iy,k0=isl; P=sc(P,1.045,1.055,k0); S=20 if big else 16; h=60 if big else 48; a=104 if av else 0; w=tw(name,S)+tw(cnt,S-4)+a+(58 if big else 48); x=cx-w/2; m=y+h/2
    fill=CORAL if big else '#ffffff'; o=''.join(path(f'M{f(cx+k*w*.36)} {f(q)}V{f(y+4)}',stroke='#8a6248',sw=3)+ell(cx+k*w*.36,q,4,None,'#6b4632') for k in (-1,1) for q in [iy+rim(P,cx+k*w*.36-ix)+3])
    o+=rect(x+3,y+9,w-6,h,INKD,16,op=.16)+rect(x,y+5,w,h,CORALD if big else c,16)+rect(x,y,w,h,fill,16)+''.join(ell(cx+k*w*.36,y+7,2.6,None,'#6b4632') for k in (-1,1))
    if av: o+=avs(x+30,m+2,15,av)
    tx=x+a+(22 if big else 18); o+=T(tx,m+S*.42,name,S,INKD,700)+T(x+w-(20 if big else 16),m+S*.42,cnt,S-4,INKD if big else MUTE,600,'end')
    if scr: BOX.setdefault(scr,[]).append((name,x,y,x+w,y+h+5))
    return g(o,id='group '+name)

# ---------- islands
def isl_friends():
    rx,ry,seed=350,186,11; e=edge(rx,ry,seed,63); C=GC['f']
    riv=f'M104 -70C150 -46 60 -22 92 14S190 70 {f(e[0])} {f(e[1]+6)}'
    gr=trail('M-250 8C-180 40 -120 -8 -40 10S20 60 70 40')+trail('M-40 12C-60 60 -130 70 -170 96',8)+trail('M120 34C180 20 200 40 250 34',8)
    gr+=smooth([(x-196,y+108) for x,y in blob(150,58,3,30,.1)],'#ffe9b8')+smooth([(x-196,y+112) for x,y in blob(140,52,3,30,.1)],SAND)+river(riv,22)+tufts(rx,ry,4,90,lambda x,y:x<-70 and y>60)
    it=[P(-150,-86,1,peak(88,150,3),id='mountain',sw=96),P(72,-96,1,peak(76,128,8),id='mountain',sw=82),P(-44,-84,1,peak(94,188,5),id='mountain',sw=100),
        P(-30,-10,1.75,stupa(),id='chedi',sw=22),P(38,2,1.45,wihan(),id='temple hall',sw=22),P(-92,-2,1.15,elephant(),id='elephant',sw=17),
        P(-262,-12,1.55,tent(0,0),id='tent',sw=16),P(-206,-26,1.35,tent(0,0,c='#ffc63f'),id='tent',sw=15),P(-214,24,1.35,fire(),id='campfire',sw=10),
        P(112,24,1,bridge(),id='bridge',sw=0),
        P(236,-14,1.5,shop(4),id='phuket shophouses',sw=50),
        P(-196,96,1.3,umbrella(),id='umbrella',sw=14),P(-150,132,1.3,umbrella('#2f9fd0'),id='umbrella',sw=14),P(-250,92,1.5,palm(0,0),id='palm',sw=12),P(-228,112,1.25,palm(0,0),id='palm',sw=10),P(-94,140,1.5,palm(0,0),id='palm',sw=12),
        P(14,98,1.15,tea(5,44),id='tea field'),P(232,74,1.35,van(),id='camper van',sw=24)]
    for x,y,s in ((-292,-34,1.4),(-246,-66,1.5),(-222,-82,1.3),(-96,-52,1.3),(-118,-38,1.1),(4,-66,1.2),(124,-60,1.4),(150,-74,1.5),(164,-48,1.2),(186,-84,1.3),(-296,18,1.2),(130,-104,1.2)): it.append(P(x,y,s,pine(0,0),id='pine',sw=9*s))
    for x,y,s,c in ((286,30,1.35,'#5cb56a'),(310,8,1.1,'#7cc65a'),(154,96,1.1,'#5cb56a'),(292,62,1,'#4fae6a'),(-40,152,1,'#5cb56a'),(80,150,1.1,'#7cc65a'),(268,96,.9,'#5cb56a')): it.append(P(x,y,s,tree(0,0,c=c),id='tree',sw=9*s))
    for x,y in ((-140,18),(74,-20),(196,14),(50,152),(-276,54),(126,142),(-62,96)): it.append(P(x,y,1.2,bush(),id='bush',sw=8))
    for x,y in ((62,66),(152,64),(174,112),(76,6)): it.append(P(x,y,.8,stone(),id='stone',sw=6))
    for i,(x,y,u) in enumerate(((-240,34,0),(-190,38,0),(-196,14,0),(-118,20,1),(-60,34,0),(-184,126,1),(190,84,0),(202,96,1),(62,112,0),(170,30,0))): it.append(P(x,y,1.1,person(up=u,hat='#f0d08a' if i==8 else None,**FR[i%4]),id='friend',sw=6))
    it.append(P(-222,136,1.1,dog(),id='dog',sw=6))
    P_=[edge(rx,ry,seed,a) for a in (28,48,95,118,140,160)]
    s=island(rx,ry,285,seed,'a_cf',gr,it,fall(blob(rx,ry,seed),e[0],25,170,'a_ff'),[([(x-196,y+108) for x,y in blob(150,58,3,30,.1)],SAND)],[(x,y+10,l) for (x,y),l in zip(P_,(44,62,54,40,58,36))],[(-90,250,64),(-30,284,52),(60,262,58),(130,214,50)],)
    pins=[(-30,-126,'เชียงใหม่'),(-234,-70,'ปาย'),(-150,94,'เกาะช้าง'),(112,-16,'กาญจนบุรี'),(236,-66,'ภูเก็ต'),(20,78,None),(232,38,None),(72,-150,None)]
    return s,[(x,y,C,l) for x,y,l in pins]
def isl_family():
    rx,ry,seed=222,122,23; e=edge(rx,ry,seed,112); C=GC['a']
    lag=lambda k,c: smooth([(x*k-52,y*k+66) for x,y in blob(104,48,9,30,.1)],c)
    gr=lag(1.24,'#ffe9b8')+lag(1.16,SAND)+lag(1,'#8fe0ea')+lag(.86,'#5cc7e0')+smooth([(x*.6-40,y*.6+66) for x,y in blob(104,48,9,30,.1)],'#43b2d6')
    sand=[(x*1.24-52,y*1.24+66) for x,y in blob(104,48,9,30,.1)]
    gr+=path(f'M-56 80Q{f(e[0]+4)} 96 {f(e[0])} {f(e[1]+6)}',stroke='#5cc7e0',sw=30)+path('M-96 60h14M-30 82h16M-70 44h10M-6 58h12',stroke='#ffffff',sw=2,op=.8)
    gr+=trail('M-150 -22C-80 -4 0 -40 60 -10S130 40 170 22',8)+tufts(rx,ry,6,34,lambda x,y:y>4 and x<80)
    it=[P(108,-52,1,peak(56,64,4,'#6fbf6a','#8bcf74',False),id='hill',sw=60),P(60,-66,1,peak(50,50,9,'#7cc56b','#97d67c',False),id='hill',sw=54),
        P(-24,-46,1.35,home(),id='house',sw=20),P(-86,-44,1.2,home('#2f8f9c','#fff3d6'),id='house',sw=18),P(34,-14,1.25,stupa(c='#c9714a',base='#eccfa8'),id='ayutthaya prang',sw=18),
        P(-142,-14,1.3,lighthouse(0,0),id='lighthouse',sw=13),P(-60,74,1.35,boat(0,0),id='boat'),P(-14,62,.75,boat(0,0,c='#2f9fd0',sail='#ffe07a'),id='boat'),
        P(150,14,1.15,mill(),id='windmill',sw=13),P(110,20,1.1,cow(),id='cow',sw=9),P(136,48,1,cow(),id='cow',sw=8),
        P(56,58,1.15,umbrella('#ffb727'),id='umbrella',sw=12),P(80,72,1.3,palm(0,0),id='palm',sw=10),P(-136,42,1.3,palm(0,0),id='palm',sw=10),P(-152,54,1,palm(0,0),id='palm',sw=8),P(62,88,1,palm(0,0),id='palm',sw=8)]
    for x,y,s in ((-118,-34,.9),(-116,-62,.9),(14,-64,.9),(166,-26,1),(184,0,.9),(-52,-70,.85),(-188,-14,.8),(110,72,.8)): it.append(P(x,y,s,tree(0,0,c='#5cb56a'),id='tree',sw=9*s))
    for i,(x,y,u) in enumerate(((26,12,1),(40,18,0),(-6,-6,0),(6,-2,1))): it.append(P(x,y,.95 if i%3 else .75,person(up=u,**FR[(i+1)%4]),id='family',sw=5))
    s=island(rx,ry,190,seed,'a_ca',gr,it,fall(blob(rx,ry,seed),e[0],31,130,'a_fa'),[(sand,SAND)],[(x,y+8,l) for (x,y),l in ((edge(rx,ry,seed,a),l) for a,l in ((22,34),(48,44),(150,34)))],[],.85)
    return s,[(x,y,C,l) for x,y,l in ((108,-104,'เขาใหญ่'),(34,-88,'อยุธยา'),(-60,36,'กระบี่'),(-86,-86,None),(-142,-88,None),(150,-34,None))]
def isl_solo():
    rx,ry,seed=142,78,31; C=GC['s']
    gr=g(track(120),x=6,y=22)+trail('M-66 26C-50 44 -36 44 -22 38',6)+tufts(rx,ry,8,30)
    it=[P(48,-32,1,peak(46,78,12),id='mountain',sw=48),P(-2,-40,1,peak(34,50,2),id='mountain',sw=36),P(-68,18,1.05,hut(),id='hut',sw=17),P(2,20,1,train(),id='train',sw=0),P(-32,38,.95,person(shirt='#ffcf4d'),id='me',sw=5),P(-12,50,.9,dog(),id='dog',sw=5)]
    for x,y,s in ((-104,-6,1.2),(-88,-30,1.1),(-32,-40,1),(-116,14,1),(92,-12,1.2),(108,4,1),(80,-30,1),(-62,-36,1.1),(-52,58,.8),(-96,32,.8),(100,24,.8),(26,58,.9)): it.append(P(x,y,s,pine(0,0),id='pine',sw=9*s))
    s=island(rx,ry,130,seed,'a_cs',gr,it,'',(),[(x,y+7,l) for (x,y),l in ((edge(rx,ry,seed,a),l) for a,l in ((40,30),(75,22),(125,34)))],[(-20,118,30),(20,112,34)],.75)
    return s,[(x,y,C,l) for x,y,l in ((48,-98,'น่าน'),(-68,-10,'เลย'),(92,-48,None),(24,2,None))]
def put(isl,x,y,s,scr,id,ps=.62,ls=13):
    b,pins=isl; return g(b,x=x,y=y,s=s,id=id)+g(*[mypin(x+a*s,y+c*s,k,l,ps,ls,scr) for a,c,k,l in sorted(pins,key=lambda p:p[1])],id=id+' pins')

def desktop():
    o=sky(1280,800,'a_sky')+rays(396,70,40)
    o+=far(470,176,.8,51)+far(938,150,.6,52)+cl(330,176,190,2,1,.75)+cl(880,110,240,3,1,.8)+cl(60,430,260,4,1,.8)+cl(1230,120,190,14,1,.8)+cl(1000,560,300,5,1,.85)+cl(250,560,240,6,1,.85)
    o+=path('M250 170C330 70 520 20 700 72S940 140 1010 196',stroke='#ffffff',sw=3.4,dash='2 11')
    o+=put(isl_solo(),172,276,1,'desktop','solo island')+sign(172,388,(blob(142,78,31),172,276,7),'ส่วนตัว','4 ทริป',GC['s'],scr='desktop')
    o+=put(isl_family(),1064,318,1,'desktop','family island')+cl(1206,560,170,7,1,.9)+cl(988,560,120,17,1)+sign(1140,476,(blob(222,122,23),1064,318,8),'ครอบครัว','6 ทริป',GC['a'],scr='desktop')
    o+=cl(330,652,260,8)+cl(930,668,240,9)
    o+=put(isl_friends(),610,424,1,'desktop','friends island')
    o+=g(balloon(),x=812,y=172,s=1.1,id='balloon')+plane(.95,8,636,58)+bird(560,130)+bird(590,118,.8)+bird(1180,100)
    o+=cl(770,772,300,21,1.1,shade='#ffffff')+cl(612,752,190,22,shade='#ffffff')+cl(480,790,360,10,1.2,shade='#ffffff')+cl(110,790,420,11,1.3,shade='#ffffff')+cl(1160,790,460,12,1.3,shade='#ffffff')+cl(830,812,320,13,1.2,shade='#ffffff')+rect(0,756,1280,44,'#ffffff')
    o+=sign(552,662,(blob(350,186,11),610,424,9),'แก๊งเพื่อน','8 ทริป',GC['f'],True,'d','desktop')
    o+=g(logo(50,48,1.15),T(82,46,'Trip Tracker',24,INKD,700),T(82,70,'18 ทริป 14 จังหวัด',15,INKD,500),id='app name')
    o+=round_(1160,48,24,ic_search(1160,48),'search')+g(avatar(1220,48,22,id='a_me',**AV[0]),id='profile')
    # recent trip peek
    x,y=28,692; o+=g(rect(x+3,y+9,356,80,INKD,20,op=.14),rect(x,y+5,356,80,'#a9d3df',20),rect(x,y,356,80,'#ffffff',20),clip('a_rc',rect(x+8,y+8,84,64,'#000',14),photo_mist(x+8,y+8,84,64,'a_p0')),
        T(x+106,y+33,'หนาวแรกบนดอย',18,INKD,700),T(x+106,y+58,'ล่าสุด เชียงใหม่ 12-15 ธ.ค. 2568',14,MUTE,500),path(f'M{x+328} {y+32}l8 8l-8 8',stroke=INK,sw=2.6),id='latest trip')
    return o+btn(1068,704,184,58,'เพิ่มทริป',20)

# ---------- photo scenes
def photo_mist(x,y,w,h,id):
    """Sunrise over the sea of mist; four friends from behind."""
    k=w/110; o=lgrad(id,[(0,'#7cc7e6'),(.55,'#ffe3b0'),(1,'#ffd0a8')])+rect(x,y,w,h,f'url(#{id})')+ell(x+w*.66,y+h*.4,11*k,None,'#fff6cf')
    ridge=lambda b,c,sd:(lambda R:path(f'M{f(x)} {f(y+h)}L{f(x)} {f(y+h*b)}'+''.join(f'L{f(x+w*(i+.5)/5)} {f(y+h*(b-R.uniform(.08,.2)))}L{f(x+w*(i+1)/5)} {f(y+h*(b+R.uniform(-.02,.06)))}' for i in range(5))+f'V{f(y+h)}Z',c))(random.Random(sd))
    o+=ridge(.58,'#8fb7c9',1)+''.join(ell(x+w*t,y+h*.64,w*.16,h*.08,'#ffffff',.9) for t in (.1,.35,.62,.9))+ridge(.74,'#5b93a0',4)+''.join(ell(x+w*t,y+h*.8,w*.18,h*.09,'#ffffff',.95) for t in (0,.28,.55,.82,1))
    o+=path(f'M{f(x)} {f(y+h)}V{f(y+h*.9)}Q{f(x+w*.5)} {f(y+h*.8)} {f(x+w)} {f(y+h*.92)}V{f(y+h)}Z','#3f8757')
    for i,c in enumerate(('#ff6b4f','#2f9fd0','#ffcf4d','#ffffff')): X=x+w*(.24+.15*i); Y=y+h*.93; o+=path(f'M{f(X-4*k)} {f(Y)}Q{f(X-4*k)} {f(Y-10*k)} {f(X)} {f(Y-10*k)}Q{f(X+4*k)} {f(Y-10*k)} {f(X+4*k)} {f(Y)}Z',c)+ell(X,Y-13*k,3.7*k,None,('#33272b','#6b3f2a','#241d22','#a8562f')[i])
    return o
def photo_camp(x,y,w,h):
    k=w/110; o=rect(x,y,w,h,'#a5e0ee')+g(peak(50,54,3),x=x+w*.3,y=y+h*.56,s=k)+g(peak(44,40,6),x=x+w*.82,y=y+h*.56,s=k)+rect(x,y+h*.54,w,h*.5,'#86cc72')
    return o+g(tea(4,40,1,'#4a9c55','#ff9fb0'),x=x+w*.72,y=y+h*.84,s=k*.8)+g(tent(0,0),x=x+w*.28,y=y+h*.78,s=k*1.25)+g(person(up=True,**FR[1]),x=x+w*.52,y=y+h*.93,s=k*1.1)+cl(x+w*.74,y+h*.16,44,3,k*.8)
def photo_night(x,y,w,h):
    k=w/110; o=rect(x,y,w,h,'#1d4a63')+ell(x+w*.8,y+h*.18,7*k,None,'#ffedb0')+rect(x,y+h*.74,w,h*.3,'#2f6a80')
    for j,(X,c) in enumerate(((.2,'#ff6b4f'),(.78,'#ffb727'))):
        a=x+w*X; b=y+h*.8; o+=rect(a-17*k,b-20*k,34*k,20*k,'#ffe9b8')+rect(a-17*k,b-9*k,34*k,11*k,'#a1735a')+''.join(rect(a+(-20+i*8)*k,b-28*k,8*k,10*k,c if i%2 else '#ffffff',2) for i in range(5))+''.join(ell(a+(-10+i*7)*k,b-10*k,2.6*k,None,('#7cc56b','#ff6b4f','#ffcf4d','#2f9fd0')[i]) for i in range(4))
    o+=path(f'M{f(x)} {f(y+h*.16)}Q{f(x+w*.5)} {f(y+h*.4)} {f(x+w)} {f(y+h*.14)}',stroke='#7fb2c4',sw=1.4)
    for t,d in ((.14,.225),(.32,.275),(.5,.285),(.68,.262),(.86,.205)): o+=ell(x+w*t,y+h*d+5*k,8*k,None,'#ffcf4d',.25)+ell(x+w*t,y+h*d+5*k,4.4*k,5.2*k,'#ffb727')+ell(x+w*t-1*k,y+h*d+4*k,1.8*k,2.6*k,'#fff0b0')
    return o+g(person(**FR[0]),x=x+w*.45,y=y+h*.96,s=k*1.15)+g(person(**FR[2]),x=x+w*.58,y=y+h*.95,s=k*1.15)

# ---------- mobile
def isl_tall():
    rx,ry,seed=158,134,17; C=GC['f']; e=edge(rx,ry,seed,58)
    gr=smooth([(x-84,y+94) for x,y in blob(92,52,3,30,.1)],'#ffe9b8')+smooth([(x-84,y+97) for x,y in blob(84,46,3,30,.1)],SAND)
    gr+=trail('M-120 -8C-70 24 -30 0 0 26S50 40 110 34',8)+river(f'M66 -48C100 -30 20 4 46 34S80 70 {f(e[0])} {f(e[1]+6)}',17)+tufts(rx,ry,4,44,lambda x,y:x<-10 and y>50)
    it=[P(-74,-58,1,peak(58,126,3),id='mountain',sw=62),P(66,-66,1,peak(54,112,8),id='mountain',sw=58),P(-6,-62,1,peak(66,166,5),id='mountain',sw=70),
        P(-10,-2,1.4,stupa(),id='chedi',sw=22),P(-102,2,1.15,tent(0,0),id='tent',sw=15),P(-72,24,1.05,fire(),id='campfire',sw=9),P(50,26,.72,bridge(),id='bridge'),P(106,2,1.05,shop(3),id='phuket shophouses',sw=34),
        P(-28,108,1.05,umbrella('#2f9fd0'),id='umbrella',sw=13),P(-122,78,1.25,palm(0,0),id='palm',sw=10),P(-106,98,1,palm(0,0),id='palm',sw=9),P(16,122,1.05,palm(0,0),id='palm',sw=10),
        P(14,72,.78,tea(4,38),id='tea field'),P(-42,20,.95,elephant(),id='elephant',sw=16),P(108,62,1,van(),id='camper van',sw=24)]
    for x,y,s in ((-136,-26,1.1),(-120,-44,1.2),(-42,-28,1),(34,-36,1),(118,-44,1.2),(134,-26,1),(96,-54,1),(-138,20,.95)): it.append(P(x,y,s,pine(0,0),id='pine',sw=9*s))
    for x,y,s in ((140,32,1),(130,84,.85),(-10,54,.7),(40,112,.85)): it.append(P(x,y,s,tree(0,0,c='#5cb56a'),id='tree',sw=9*s))
    for i,(x,y,u) in enumerate(((-88,34,0),(-56,36,1),(-84,114,1),(84,78,0),(24,30,0),(-6,96,1))): it.append(P(x,y,1,person(up=u,**FR[i%4]),id='friend',sw=5))
    P_=[(edge(rx,ry,seed,a),l) for a,l in ((22,40),(86,44),(112,34),(142,46),(165,30))]
    s=island(rx,ry,215,seed,'a_ct',gr,it,fall(blob(rx,ry,seed),e[0],20,120,'a_ft'),[([(x-84,y+94) for x,y in blob(92,52,3,30,.1)],SAND)],[(x,y+9,l) for (x,y),l in P_],[(-34,196,44),(14,214,40),(50,184,40)],.9)
    return s,[(x,y,C,l) for x,y,l in ((-10,-94,'เชียงใหม่'),(-102,-30,'ปาย'),(106,-34,'ภูเก็ต'),(-66,102,'เกาะช้าง'),(50,4,None),(12,60,None),(110,40,None),(66,-128,None))]
def mini(kind,cid):
    it={'f':[P(-7,-3,.2,peak(60,110,5)),P(8,1,.36,stupa())],'a':[P(-7,0,.55,home()),P(10,1,.62,palm(0,0))],'s':[P(8,-2,.24,peak(46,78,12)),P(-9,1,.62,pine(0,0)),P(-1,3,.45,pine(0,0))]}[kind]
    return island(25,12,24,7,cid,'',it,th=.4)
def mobile_home():
    o=sky(390,844,'a_msky')+rays(326,200,24)+cl(60,226,150,2,1,.8)+cl(330,300,130,3,1,.85)+far(64,196,.55,51)
    o+=g(isl_solo()[0],x=-62,y=500,s=.72,id='solo island peek')+g(isl_family()[0],x=476,y=488,s=.6,id='family island peek')
    o+=path('M-20 370C30 220 120 150 214 156S380 240 420 350',stroke='#ffffff',sw=3,dash='2 10')+plane(.62,0,206,156)
    o+=put(isl_tall(),195,418,1,'mobile_home','friends island',.56,13)
    o+=cl(276,640,96,18,shade='#ffffff')+cl(60,664,230,8,1,shade='#ffffff')+cl(330,676,240,9,1,shade='#ffffff')+cl(196,700,260,10,1,shade='#ffffff')
    o+=rect(0,672,390,172,'#ffffff')
    o+=statusbar(INKD,font=M)
    o+=g(T(24,92,'แก๊งเพื่อน',32,INKD,700),T(24,120,'8 ทริป',18,INKD,600),avs(103,114,13,'m'),id='group heading')
    o+=round_(290,86,22,ic_search(290,86),'search')+g(avatar(344,86,20,id='a_me2',**AV[0]),id='profile')
    o+=btn(24,672,342,54,'เพิ่มทริป',19)
    for i,(k,n,c) in enumerate((('f','แก๊งเพื่อน','8'),('a','ครอบครัว','6'),('s','ส่วนตัว','4'))):
        X=74+i*121; a=k=='f'; o+=g(rect(X-56,742,112,82,light(GC[k],.76) if a else '#ffffff',18),g(mini(k,'a_mi'+k),x=X,y=770),T(X,815,n,14,INKD if a else MUTE,700 if a else 500,'middle'),ell(X+38,760,11,None,GC[k]),T(X+38,765,c,14,INKD,700,'middle'),id='tab '+n)
    return o+homebar(INKD)
def mobile_trip():
    H=372; seed=41; rx,ry=236,112
    gr=trail('M10 -20C30 20 -30 50 20 110',20)+tufts(rx,ry,14,46)
    it=[P(2,-20,3.05,stupa(),id='chedi doi suthep',sw=24*3),P(-122,-8,2.1,wihan(),id='temple hall',sw=40),P(150,14,2.1,elephant(),id='elephant',sw=34)]
    for x,y,s in ((-190,-40,2.2),(-168,-56,1.9),(114,-46,2.1),(152,-38,2.4),(188,-18,2),(90,-60,1.7),(-206,-8,1.8)): it.append(P(x,y,s,pine(0,0),id='pine',sw=9*s))
    for i,(x,y,u) in enumerate(((-74,46,1),(-46,50,0),(44,46,0),(72,50,1))): it.append(P(x,y,1.75,person(up=u,**FR[i]),id='friend',sw=10))
    for x,y in ((-52,16),(66,18)): it.append(P(x,y,1.7,lamp(),id='lantern',sw=5))
    for x,y in ((-150,34),(112,46),(-104,28),(178,38)): it.append(P(x,y,1.6,bush(),id='bush',sw=12))
    s=sky(390,H+40,'a_tsky')+rays(118,84,22)+cl(320,118,130,3,1,.9)+g(peak(130,196,5),x=300,y=262,id='mountain')+g(peak(140,168,3),x=80,y=262,id='mountain')+g(peak(90,110,8),x=205,y=266,id='mountain')
    s+=cl(60,196,170,4,1,.96)+cl(200,190,200,5,1,.96)+cl(350,200,180,6,1,.96)+bird(250,110)+bird(276,100,.8)
    s+=g(island(rx,ry,160,seed,'a_ctr',gr,it,th=1.4),x=195,y=292,id='เชียงใหม่ close up')
    o=clip('a_tc',rect(0,0,390,H+40,'#000'),s)+mypin(197,90,GC['f'],None,.8,air=True)
    y=H; o+=rect(0,y,390,844-y,'#ffffff',28)+rect(0,y+40,390,844-y-40,'#ffffff')+rect(173,y+10,44,5,'#b9d6de',2.5)
    o+=T(24,y+52,'หนาวแรกบนดอย',27,INKD,700)+T(24,y+80,'เชียงใหม่ 12-15 ธ.ค. 2568',15,MUTE,500)
    o+=g(rect(258,y+61,108,28,light(GC['f'],.76),14),ell(274,y+75,4.5,None,GC['f']),T(284,y+80,'แก๊งเพื่อน',14,INKD,600),id='group chip')
    o+=g(avs(41,y+116,16,'t'),T(152,y+121,'ไปกัน 4 คน',15,INK,500),id='friends')
    o+=lines(24,y+164,['ตื่นตีห้าไปดูทะเลหมอก','หนาวจนมือชา แต่คุ้มมาก'],17,1.55,fill=INK,font=M,w=500)
    py=y+212; ph=112; ws=[(24,146),(178,90),(276,90)]
    for i,((px,w),fn) in enumerate(zip(ws,(lambda *a:photo_mist(*a,'a_p1'),photo_camp,photo_night))): o+=g(clip(f'a_ph{i}',rect(px,py,w,ph,'#000',14),fn(px,py,w,ph)),id='photo')
    sy=py+ph+42; X=[62,195,328]; o+=path(f'M62 {sy}Q128 {sy-20} 195 {sy}T328 {sy}',stroke=GC['f'],sw=3,dash='1 9')
    ics=(g(stupa(),y=13,s=.58),g(peak(17,30,5),y=6),g(lamp(),x=-7,y=15,s=1.15)+g(lamp(15),x=8,y=15,s=1.15))
    for a,i,n in zip(X,ics,('ดอยสุเทพ','ม่อนแจ่ม','ถนนคนเดิน')): o+=g(ell(a,sy,25,None,'#d4f0f3'),g(i,x=a,y=sy),T(a,sy+46,n,14,INKD,600,'middle'),id='stop '+n)
    return o+statusbar(INKD,font=M)+round_(46,76,22,ic_back(44,76),'back')+round_(344,76,22,ic_edit(344,76),'edit')+homebar(INKD)

# ---------- motion storyboard
def motion():
    o=sky(1280,340,'a_mo')+cl(330,60,150,2,1,.7)+cl(980,70,170,3,1,.7)+cl(650,44,120,5,1,.7)
    o+=''.join(cl(x,262,300,20+i,1,.95,shade='#ffffff') for i,x in enumerate((60,330,620,900,1200,1050)))+rect(0,240,1280,100,'#ffffff')
    o+=path('M160 284H1120',stroke='#b9dce4',sw=4)
    def scene(k):
        up=k==3; hop=9 if k==1 else 0; sq={0:'1 1',1:'1.1 .82',2:'.97 1.05',3:'1 1'}[k]; oy=178+(12 if k==1 else 0)
        it=[P(-66,-16,1,peak(34,56,3),id='mountain',sw=36)]
        for x,y,s in ((-96,0,.85),(76,-14,1),(92,0,.8),(58,-26,.8)): it.append((y,g(pine(0,0),x=x,y=y-hop,s=s),ell(x+4,y,9*s,4*s,'#1b5a45',.24)))
        for i,(x,y) in enumerate(((-52,20),(-32,28),(50,24),(70,16))): z=(14,20,18,12)[i] if up else hop*1.4; it.append((y,g(person(up=k>0,s=1.05,**FR[i]),x=x,y=y-z),ell(x+2,y,6,2.6,'#1b5a45',.24)))
        gr=tufts(112,48,3,14)
        if k==0: gr+=ell(4,0,22,10,'#1b5a45',.2)+path('M-30 0a34 15 0 1 0 68 0a34 15 0 1 0 -68 0',stroke='#ffffff',sw=2.4,dash='6 7')
        if k==1: gr+=ell(4,0,26,11,'#1b5a45',.25)
        if k>=2: gr+=ell(4,2,30,14,'#c79a6b')
        if k==2: it.append((1,g(stupa(),x=4,y=2,s='1.05 1.62',id='chedi overshoot'),ell(16,4,26,10,'#1b5a45',.24)))
        if k==3: it.append((1,g(stupa(),x=4,y=2,s=1.3,id='chedi'),ell(18,4,28,11,'#1b5a45',.24)))
        return g(island(112,48,88,13,f'a_cm{k}',gr,it,th=.7),x=0,y=oy,s=sq,id='island')
    cap=(('0.0 วิ','หมุดหล่นลงมาจากฟ้า'),('0.2 วิ','เกาะยุบรับแรง ทุกอย่างเด้ง'),('0.4 วิ','เจดีย์ผุดจากหญ้า ยืดเกินแล้วคืนตัว'),('0.9 วิ','ทุกคนเฮ เกาะโตขึ้นอีกทริป'))
    for k in range(4):
        cx=160+320*k; b=''
        if k==1: b+=path('M-140 150q-10 28 0 56M140 150q10 28 0 56',stroke='#ffffff',sw=4)+path('M-152 164q-6 14 0 28M152 164q6 14 0 28',stroke='#ffffff',sw=3)
        b+=scene(k)
        if k==0:
            b+=''.join(g(mypin(0,0,c,None,.95,air=True),x=4,y=y) for y,c in ((54,'#f3d9d4'),(86,'#f9ab9c')))+path('M-24 4V44M32 4V44M-34 30V56M42 30V56',stroke='#ffffff',sw=4)+g(mypin(0,0,GC['f'],None,1,air=True),x=4,y=122)
        if k==1:
            b+=g(mypin(0,0,GC['f']),x=4,y=188,s='1.75 1.3',id='squashed pin')+''.join(ell(4+a,190+c,r,r*.75,'#ffffff',.95) for a,c,r in ((-34,2,9),(-46,-3,6),(36,2,9),(48,-3,6),(-22,8,6),(24,8,6)))
            b+=path('M-40 172l-12 -10M48 172l12 -10M-30 160l-7 -13M38 160l7 -13',stroke=GC['f'],sw=3)
        if k==2:
            b+=''.join(poly([(4+x-5,y),(4+x,y-5),(4+x+5,y),(4+x,y+4)],c) for x,y,c in ((-40,150,'#7cc56b'),(46,146,'#7cc56b'),(-52,166,'#a1735a'),(58,164,'#a1735a'),(-34,128,'#5aa653'),(40,122,'#a1735a')))
            b+=path('M-34 112V78M42 112V78M-46 124V104M54 124V104',stroke='#ffffff',sw=4)
            b+=g(mypin(0,0,GC['f'],None,.7,air=True),x=4,y=72,id='pin rides up')
        if k==3:
            R=random.Random(9)
            for i in range(80):
                a=R.uniform(-168,-12); d=R.uniform(48,140); x,y=4+d*cos(rad(a))*1.05,146+d*sin(rad(a))
                if y<14 or (abs(x-4)<46 and y<100): continue
                b+=g(rect(-4.2,-2.4,8.4,4.8,R.choice(('#ff6b4f','#ffcf4d','#2f9fd0','#ffffff','#ff9fb0','#5cb56a')),1),x=x,y=y,rot=R.uniform(0,180))
            b+=mypin(4,96,GC['f'],'เชียงใหม่',.68,14)
        t,c=cap[k]; b+=ell(0,284,8,None,GC['f'])+ell(0,284,3.4,None,'#ffffff')
        b+=T(0,309,t,15,'#b2361f',700,'middle')+T(0,330,c,15,INKD,600,'middle')
        o+=g(b,x=cx,id=f'frame {t}')
    return o

SCREENS={'desktop':(1280,800,desktop()),'mobile_home':(390,844,mobile_home()),'mobile_trip':(390,844,mobile_trip()),'motion':(1280,340,motion())}
def overlaps():
    return [(s,a[0],b[0]) for s,L in BOX.items() for i,a in enumerate(L) for b in L[i+1:] if a[1]<b[3] and b[1]<a[3] and a[2]<b[4] and b[2]<a[4]]
if __name__=='__main__':
    assert not overlaps(),overlaps()
    preview(SCREENS,'a')
