"""Concept D: รถไฟสายความทรงจำ (Memory Line). Dusk diorama, trips are stations on coloured rail lines."""
from lib import *
import random, re
FN='Sarabun'
INK,PANEL,PANEL2,OFF,MUTE,WARM,SUN='#0e2238','#132c42','#1c3d57','#f2f7f5','#a9c4cf','#ffd27a','#ff9a62'
LC={'f':'#ff7d6b','a':'#ffd05a','s':'#6fd6ff'}            # friends / fAmily / solo
LN={'f':'แก๊งเพื่อน','a':'ครอบครัว','s':'ส่วนตัว'}
HILL=('#1d4f5c','#2b6b68','#3f8a78')
def T(x,y,s,size=16,fill=OFF,w=400,anchor='start',op=None): return text(x,y,s,size,fill,FN,w,anchor,op)
def dusk(s,t=.38,to='#163a52'): return re.sub(r'#[0-9a-fA-F]{6}\b',lambda m:mix(m[0],to,t),s)
def inv(X,Y): a,b=X/C30,Y/S30; return ((a+b)/2,(b-a)/2)
def smooth(pts,closed=False,n=10):
    N=len(pts); out=[]
    for i in range(N if closed else N-1):
        P=[pts[(i+k)%N] if closed else pts[max(0,min(N-1,i+k))] for k in (-1,0,1,2)]
        for j in range(n):
            t=j/n; out.append(tuple(.5*(2*P[1][a]+(P[2][a]-P[0][a])*t+(2*P[0][a]-5*P[1][a]+4*P[2][a]-P[3][a])*t*t+(3*P[1][a]-P[0][a]-3*P[2][a]+P[3][a])*t**3) for a in (0,1)))
    return out if closed else out+[pts[-1]]
def d_of(pts,closed=True): return 'M'+'L'.join(f'{f(x)} {f(y)}' for x,y in pts)+('Z' if closed else '')

# ---------- light
def glow(X,Y,r,op=.55,c=WARM,ry=None): return ''.join(ell(X,Y,r*q,(ry or r)*q,c,round(op*a,3)) for q,a in ((1,.035),(.88,.04),(.77,.045),(.66,.05),(.56,.055),(.46,.065),(.37,.08),(.28,.1),(.2,.14),(.12,.2)))
def lamp(X,Y,s=1): return path(f'M{f(X)} {f(Y)}V{f(Y-17*s)}',stroke='#0b2234',sw=1.6*s)+glow(X,Y-19*s,17*s,.7)+ell(X,Y-19*s,2.8*s,3.2*s,'#fff0c4')+ell(X,Y,12*s,5*s,WARM,.14)
def stars(w,h,n,seed=3):
    R=random.Random(seed); return g(*[ell(R.uniform(0,w),R.uniform(0,h)*R.uniform(.3,1),R.choice((.7,.9,1.3)),None,'#e9f3ee',round(R.uniform(.35,.95),2)) for _ in range(n)],id='ดาว')
def fireflies(pts): return g(*[glow(x,y,7,.8,'#ffe58f')+ell(x,y,1.3,None,'#fff6cf') for x,y in pts],id='หิ่งห้อย')
def lantern(X,Y,s=1): return g(glow(0,-6,20,.7),path('M-5 0L-6.5 -11Q0 -16 6.5 -11L5 0Z','#ffb45c'),path('M-2 0L-2.6 -12Q0 -14 2.6 -12L2 0Z','#ffe3a1'),ell(0,0,5,1.6,'#fff0c4'),x=X,y=Y,s=s)
def birds(X,Y,s=1,c='#17384f'): return g(*[path(f'M{x-6} {y-2}Q{x-3} {y-5} {x} {y}Q{x+3} {y-5} {x+6} {y-2}',stroke=c,sw=1.5) for x,y in ((0,0),(15,-7),(27,1),(-14,-8))],x=X,y=Y,s=s)
def strato(X,Y,w,c,op): return ell(X,Y,w,w*.045,c,op)+ell(X+w*.3,Y-w*.05,w*.55,w*.035,c,op)+ell(X-w*.35,Y+w*.05,w*.5,w*.03,c,op)

# ---------- landscape props, all placed by screen ground point X,Y
def shade(X,Y,r,op=.3): return ell(X+r*.35,Y+r*.08,r*1.25,r*.55,'#071a29',op)
def peak(X,Y,rx,h,c,seed=1,rim=.5):
    R=random.Random(seed); j=lambda a:R.uniform(-a,a); ry=rx*.34
    L,Rr,pk=(X-rx,Y),(X+rx,Y),(X+j(rx*.1),Y-h); M=(X+rx*.12,Y+ry)
    zig=[(X+rx*.13+j(rx*.04),Y-h*.72),(X-rx*.02+j(rx*.05),Y-h*.48),(X+rx*.18,Y-h*.2)]
    lft=[(X-rx*.86,Y-h*.12),(X-rx*.55+j(rx*.05),Y-h*.42),(X-rx*.36,Y-h*.58),(X-rx*.17,Y-h*.85)]
    rgt=[(X+rx*.2,Y-h*.82),(X+rx*.42+j(rx*.05),Y-h*.52),(X+rx*.62,Y-h*.38),(X+rx*.88,Y-h*.1)]
    base_l=[(X-rx*.55,Y+ry*.72),(X-rx*.98,Y+ry*.1)]; base_r=[(X+rx*.98,Y+ry*.1),(X+rx*.62,Y+ry*.74)]
    lit=mix(c,'#ffffff',.06); o=poly([pk]+rgt+[Rr]+base_r+[M]+zig[::-1],dark(c,.42,'#0b2133'))
    o+=poly([pk]+zig+[M]+base_l+[L]+lft,lit)
    o+=poly([pk,zig[0],zig[1],(X-rx*.3,Y-h*.34),lft[2],lft[3]],mix(lit,SUN,rim*.55))+poly([pk,zig[0],(X-rx*.12,Y-h*.62),lft[3]],mix(lit,'#ffc08a',rim))
    o+=poly([lft[1],(X-rx*.3,Y-h*.34),(X-rx*.42,Y+ry*.2),lft[0]],mix(lit,SUN,rim*.22))+poly([rgt[1],rgt[2],(X+rx*.5,Y),(X+rx*.3,Y-h*.14)],dark(c,.3,'#0b2133'))
    return o
def mound(X,Y,rx,h,c,rim=.25):
    ry=rx*.36; d=lambda a,b,k:f'M{f(X-rx)} {f(Y)}C{f(X-rx*.8)} {f(Y-h*k)} {f(X-rx*.35)} {f(Y-h)} {f(X)} {f(Y-h)}'
    full=d(0,0,.8)+f'C{f(X+rx*.35)} {f(Y-h)} {f(X+rx*.8)} {f(Y-h*.8)} {f(X+rx)} {f(Y)}A{f(rx)} {f(ry)} 0 0 1 {f(X-rx)} {f(Y)}Z'
    shad=f'M{f(X+rx*.05)} {f(Y-h)}C{f(X+rx*.4)} {f(Y-h)} {f(X+rx*.8)} {f(Y-h*.8)} {f(X+rx)} {f(Y)}A{f(rx)} {f(ry)} 0 0 1 {f(X+rx*.1)} {f(Y+ry*.99)}C{f(X+rx*.62)} {f(Y+ry*.3)} {f(X+rx*.55)} {f(Y-h*.6)} {f(X+rx*.05)} {f(Y-h)}Z'
    return path(full,c)+path(shad,dark(c,.26,'#0b2133'))+path(f'M{f(X-rx*.93)} {f(Y-h*.2)}C{f(X-rx*.75)} {f(Y-h*.72)} {f(X-rx*.35)} {f(Y-h*.98)} {f(X)} {f(Y-h*.985)}',stroke=mix(c,SUN,rim*2),sw=1.6,op=.8)
def terrace(X,Y,rx,n=5,h=8,c='#3f8a78',seed=2):
    """Rice terraces: shrinking blobs, water shine on each step."""
    R=random.Random(seed); ph=[R.uniform(0,6.3) for _ in range(3)]; o=''
    for i in range(n):
        k=1-i*.17; r=[(math.cos(a),math.sin(a),1+.09*math.sin(2*a+ph[0])+.06*math.sin(3*a+ph[1])) for a in [math.tau*j/36 for j in range(36)]]
        P=[(X+rx*k*q*ca+i*rx*.05,Y+rx*k*q*sa*.42-i*h) for ca,sa,q in r]; Q=[(x,y+h) for x,y in P]
        cc=mix(c,'#8fc48a',i*.1); o+=path(d_of(Q),dark(cc,.42,'#0b2133'))+path(d_of([p for p in P[18:]]+[p for p in P[:1]]+[(x,y+h) for x,y in P[:19]]),dark(cc,.42,'#0b2133'))+path(d_of(P),cc)
        W=[(X+rx*(k-.05)*q*ca+i*rx*.05,Y+rx*(k-.05)*q*sa*.42-i*h) for ca,sa,q in r]; o+=path(d_of(W[14:30],False),stroke='#ffd9a0',sw=1.4,op=.55)
    return o
def tr(X,Y,s=1,kind='t',c=None):
    p=pine(0,0,0,1,c or '#2b7a68') if kind=='p' else palm(0,0,0,1,c or '#3fa07a') if kind=='m' else tree(0,0,0,1,c or '#3f9a78')
    return shade(X,Y,9*s,.28)+g(dusk(p,.22),x=X,y=Y,s=s)
def quad(p0,du,dv,z,h,c,op=None): x,y=p0; return poly([iso(x,y,z),iso(x+du,y+dv,z),iso(x+du,y+dv,z+h),iso(x,y,z+h)],c,op=op)
def house(X,Y,s=1,roof='#c2604a',w=22,d=16,h=11,wall='#d9dfd6'):
    o=dusk(gable(-w/2,-d/2,0,w,d,h,roof,wall),.36); n=max(2,int(w//9))
    for i in range(n): o+=quad((-w/2+w*(i+.28)/n,d/2),w*.42/n,0,3,5.5,WARM)
    return shade(X,Y,w*.7*s,.3)+glow(X-w*.4*s,Y+d*.35*s,w*.9*s,.35)+g(o+quad((w/2,-3),0,6,0,7,'#ffb765'),x=X,y=Y,s=s)
def viharn(X,Y,s=1,roof='#a8483c',gold='#ffcf6b'):
    """Lanna temple hall: three nested roofs and gold finials."""
    o=dusk(box(-26,-15,0,52,30,4,'#cfd6d0'),.3)
    for i,(w,d,z,rh) in enumerate(((44,24,14,8),(36,20,20,9),(28,15,27,11))):
        o+=dusk(gable(-w/2,-d/2,4 if i==0 else z-1,w,d,z-4 if i==0 else 4,roof,'#e9e2cf',rh,3),.24)
        a=iso(w/2+3,0,z+rh+(0 if i else 0)); 
        for sx in (1,-1):
            q=iso(sx*(w/2+3),0,z+rh+(4 if i else 0)-(4 if i else 0)); o+=path(f'M{f(q[0])} {f(q[1])}q{3*sx} -2 {2*sx} -7',stroke=gold,sw=1.6)
    for i in range(4): o+=quad((-19+i*10.5,12.2),5,0,5,7,WARM)
    return shade(X,Y,34*s,.35)+glow(X-8*s,Y+4*s,44*s,.45)+g(o+quad((22.2,-4),0,8,4,9,'#ffb765'),x=X,y=Y,s=s)
def goldchedi(X,Y,s=1,c='#ffc24d',base='#e8ddc4',t=.12): return shade(X,Y,22*s,.35)+glow(X,Y-24*s,52*s,.6)+g(dusk(chedi(0,0,0,1,c,base),t),x=X,y=Y,s=s)+ell(X,Y-62*s,1.6*s,None,'#fff6cf')
def karst(X,Y,s=1,seed=1):
    R=random.Random(seed); a=R.uniform(-3,3); c=mix('#8fa79c','#1f4a63',.35)
    o=ell(3,2,25,7,'#0a2638',.45)+path(f'M-21 0Q-24 -22 {-15+a} -44Q-10 -62 0 -62Q13 -62 15 -40Q23 -20 20 0Q0 8 -21 0Z',c)+path('M4 -61Q14 -58 15 -40Q23 -20 20 0Q12 5 2 4Q9 -12 4 -28Q10 -44 4 -61Z',dark(c,.35,'#0b2133'))
    o+=path('M-15 -40Q-20 -20 -17 -4',stroke=mix(c,SUN,.6),sw=2,op=.7)+path('M-6 -36Q-10 -22 -7 -8M8 -30Q12 -18 9 -6',stroke=dark(c,.3,'#0b2133'),sw=1.4,op=.7)
    o+=path('M-18 -39Q-20 -58 -7 -64Q2 -71 11 -62Q20 -54 16 -38Q10 -47 5 -40Q-2 -50 -7 -40Q-12 -46 -18 -39Z','#2f7a66')+path('M-15 -46Q-14 -58 -6 -61',stroke='#6db890',sw=2.4)+path('M12 -16Q18 -22 21 -10Q16 -8 12 -16Z','#2f7a66')
    return g(o,x=X,y=Y,s=s)
def longtail(X,Y,s=1,c='#c96a43',flip=1):
    o=ell(0,4,24,4.5,'#0a2638',.4)+path('M-25 -9Q-16 1 0 1Q15 1 21 -3Q17 7 3 7Q-14 7 -25 -9Z',c)+path('M-25 -9Q-16 1 0 1Q15 1 21 -3L20 -1Q12 4 0 3.5Q-15 3 -25 -9Z',mix(c,'#ffd9a0',.45))+path('M-6 1V-9M9 0V-9',stroke='#0b2234',sw=1.4)+path('M-10 -9Q2 -14 13 -9Z','#e8d3a8')+path('M-24 -8l-3 6M-23 -7l1 6',stroke=LC['a'],sw=1.8)+glow(2,-4,12,.8)+ell(2,-4,1.8,None,'#fff0c4')
    return f'<g transform="translate({f(X)} {f(Y)}) scale({f(s*flip)} {f(s)})">{o}</g>'
def elephant(X,Y,s=1,flip=1,c='#8fa9b3'):
    o=ell(1,1,17,4,'#071a29',.35)+rect(-10,-11,5.5,11,dark(c,.25,'#0b2133'),2)+rect(6,-11,5.5,11,dark(c,.25,'#0b2133'),2)+rect(-6,-10,5.5,11,c,2)+rect(9.5,-10,5.5,11,c,2)+ell(3,-16,14,9.5,c)+ell(-10,-20,8,8,c)
    o+=path('M-16 -19Q-20 -12 -17 -5Q-16 -2 -20 -2',stroke=c,sw=4)+path('M-7 -26Q2 -27 2 -18Q0 -11 -6 -14Z',light(c,.18))+ell(-13,-21,1.2,None,INK)+path('M16 -18Q20 -13 18 -8',stroke=c,sw=1.6)+path('M-15 -14q-3 1 -5 -1',stroke=OFF,sw=1.8)
    return f'<g transform="translate({f(X)} {f(Y)}) scale({f(s*flip)} {f(s)})">{o}</g>'
def turbine(X,Y,s=1,a=20):
    o=path('M-1.6 0L-.9 -58H.9L1.6 0Z','#dfeae6')+''.join(path(f'M0 -58Q{f(5*math.cos(r+.5))} {f(-58+5*math.sin(r+.5))} {f(27*math.cos(r))} {f(-58+27*math.sin(r))}L0 -58Z','#f2f7f5',stroke='#f2f7f5',sw=1) for r in [math.radians(a+120*i) for i in range(3)])
    return shade(X,Y,6*s,.3)+g(o+ell(0,-58,2.4,None,'#ffb765'),x=X,y=Y,s=s)
def person(X,Y,s=1,shirt='#ff7d6b',hair='#2b2430',arms=None,bag=None):
    o=ell(0,0,4.4,1.8,'#071a29',.4)+path('M-1.6 -1V-5M1.6 -1V-5',stroke='#1b3346',sw=2)+(rect(-4.6,-11,3,6,bag,1.4) if bag else '')+rect(-3.1,-12,6.2,8.4,shirt,2.8)
    if arms: o+=path('M-2.6 -10L-6.5 -15M2.6 -10L6.5 -15',stroke=shirt,sw=2)
    return g(o+ell(0,-15.2,3.7,3.7,'#f2c19a')+path('M-3.9 -15Q-4 -19.6 0 -19.6Q4 -19.6 3.9 -15Q1.5 -17 -3.9 -15Z',hair),x=X,y=Y,s=s)

# ---------- solids along the track. p(u,v,z): u forward, v to the visible side, z up
def frame(c,d,k=1,ku=1,kz=1):
    n=(d[1],-d[0]); n=n if n[0]+n[1]>0 else (-n[0],-n[1])
    def p(u,v,z): return iso(c[0]+(u*ku*d[0]+v*n[0])*k,c[1]+(u*ku*d[1]+v*n[1])*k,z*k*kz)
    p.d,p.n,p.k=d,n,k; return p
def lum(p,nu,nv,nz):
    x,y=nu*p.d[0]+nv*p.n[0],nu*p.d[1]+nv*p.n[1]; return .52*nz+.62*max(0,y)+.16*max(0,x)
def tone(c,l): return mix(dark(c,.48,'#0b2133'),mix(c,'#ffe2b8',.22),max(0,min(1,l*1.35)))
def tube(p,prof,u0,u1,c,cap=None):
    """Extrude closed profile [(v,z)] (counter-clockwise seen from +u) along the track."""
    o='';n=len(prof)
    for i in range(n):
        a,b=prof[i],prof[(i+1)%n]; nv,nz=b[1]-a[1],-(b[0]-a[0]); m=math.hypot(nv,nz) or 1; nv,nz=nv/m,nz/m
        if nv*(p.n[0]+p.n[1])+nz>.001:
            q=tone(c,lum(p,0,nv,nz)); o+=poly([p(u0,*a),p(u1,*a),p(u1,*b),p(u0,*b)],q,q,.6)
    e=u1 if p.d[0]+p.d[1]>0 else u0; q=tone(cap or c,lum(p,1 if e==u1 else -1,0,0)*1.05)
    return o+poly([p(e,*a) for a in prof],q,q,.4)
def arch(w,z0,z1,z2,n=8): return [(-w,z0),(w,z0),(w,z1)]+[(w*math.cos(math.pi*i/n),z1+(z2-z1)*math.sin(math.pi*i/n)) for i in range(1,n)]+[(-w,z1)]
def disc(p,u,z,r,v=None,face=False,n=16): return [p(u,(v or 0)+r*math.cos(math.tau*i/n),z+r*math.sin(math.tau*i/n)) if face else p(u+r*math.cos(math.tau*i/n),v,z+r*math.sin(math.tau*i/n)) for i in range(n)]
def wheels(p,us,r=3.4):
    o=''
    for u in us: o+=poly(disc(p,u,r,r,7.2),'#0b2234')+poly(disc(p,u,r,r*.45,7.3),'#8fb3bd')
    return o
CARL=44
def car(p,c,seed=1,open_=0,lit=1):
    R=random.Random(seed); L=20; o=poly([p(-L,-7,0),p(L,-7,0),p(L,9,0),p(-L,9,0)],'#071a29',op=.4)+wheels(p,(-13,-6,6,13))
    o+=tube(p,arch(7,3,17,24),-L,L,c)
    o+=poly([p(-L,7.1,5),p(L,7.1,5),p(L,7.1,7.4),p(-L,7.1,7.4)],mix(c,'#ffffff',.5))
    for i,u in enumerate((-13.5,0,13.5)):
        door=open_ and i==1
        if door: o+=poly([p(u-5*open_,7.2,4),p(u+5*open_,7.2,4),p(u+5*open_,7.2,18),p(u-5*open_,7.2,18)],'#fff0c4')
        else:
            o+=poly([p(u-4.6,7.2,9.4),p(u+4.6,7.2,9.4),p(u+4.6,7.2,17),p(u-4.6,7.2,17)],WARM if lit else '#5f7f88')
            X,Y=p(u+R.uniform(-1.4,1.4),7.3,12.4); s=p.k; o+=ell(X,Y+2.6*s,2.8*s,1.9*s,R.choice((LC['f'],LC['s'],'#7fd0a8','#f2f7f5')))+ell(X,Y,2.1*s,2.3*s,'#e8b48c')+path(f'M{f(X-2.3*s)} {f(Y)}Q{f(X-2*s)} {f(Y-3*s)} {f(X)} {f(Y-2.9*s)}Q{f(X+2*s)} {f(Y-3*s)} {f(X+2.3*s)} {f(Y)}Q{f(X)} {f(Y-1.6*s)} {f(X-2.3*s)} {f(Y)}Z','#2b2430')
    for v in (-3,3):   # end windows
        if p.d[0]+p.d[1]>0: o+=poly([p(L+.1,v-2.2,9.5),p(L+.1,v+2.2,9.5),p(L+.1,v+2.2,16),p(L+.1,v-2.2,16)],'#ffc26b')
    return o
def engine(p,c='#2fa394',happy=True):
    s=p.k; o=poly([p(-22,-7,0),p(25,-7,0),p(25,9,0),p(-22,9,0)],'#071a29',op=.4)+wheels(p,(-14,),4.4)+wheels(p,(0,9,18),3.4)
    o+=tube(p,[(-7,3),(7,3),(7,7),(-7,7)],-21,24,'#c2483f')
    o+=tube(p,arch(7.6,7,20,27),-21,-4,c)+poly([p(-17,7.7,12),p(-8,7.7,12),p(-8,7.7,20),p(-17,7.7,20)],WARM)
    ring=lambda r:[(r*math.sin(-math.tau*i/18+math.pi)*-1,14+r*math.cos(math.tau*i/18)) for i in range(18)]
    R7=[(7*math.cos(math.tau*i/20),14+7*math.sin(math.tau*i/20)) for i in range(20)]; R8=[(7.4*math.cos(math.tau*i/20),14+7.4*math.sin(math.tau*i/20)) for i in range(20)]
    o+=tube(p,R7,-4,21,c)+tube(p,R8,3,5,WARM)+tube(p,R8,12,14,WARM)+tube(p,R8,20.5,23.5,'#14384c','#e9efe6')
    X,Y=p(3,0,20); o+=ell(X,Y,3.6*s,3*s,WARM)
    X,Y=p(16,0,20); o+=path(f'M{f(X-2.4*s)} {f(Y+1*s)}L{f(X-3.6*s)} {f(Y-10*s)}H{f(X+3.6*s)}L{f(X+2.4*s)} {f(Y+1*s)}Z','#14384c')+ell(X,Y-10*s,4.4*s,2.1*s,'#c2483f')+ell(X,Y-10.4*s,2.6*s,1.1*s,INK)
    if p.d[0]+p.d[1]>0:   # little face + headlight
        for v in (-3,3): X,Y=p(23.6,v,14.6); o+=ell(X,Y,1.1*s,1.5*s,INK)
        a,b,m=p(23.6,-2.4,11.8),p(23.6,2.4,11.8),p(23.6,0,9.2); o+=path(f'M{f(a[0])} {f(a[1])}Q{f(m[0])} {f(m[1])} {f(b[0])} {f(b[1])}',stroke=INK,sw=1.1*s)
        X,Y=p(23.8,0,21.6); o+=glow(X,Y,15*s,.6)+ell(X,Y,2.9*s,None,'#fff6d8',None,'#c98a3a',.8*s)
        o+=poly([p(24,-7,1),p(24,7,1),p(24,7,6),p(24,-7,6)],'#e9efe6')+poly([p(24.1,-4,1),p(24.1,0,1),p(24.1,3,6),p(24.1,-1,6)],'#c2483f')
    return o
def beam(p,l=80): return ''.join(poly([p(24,-3,8),p(24,3,8),p(24+l*q,8+14*q,0),p(24+l*q,-8-14*q,0)],WARM,op=.09) for q in (1,.8,.6,.4))
def steam(X,Y,s=1,dirx=1,n=5,c='#dfe9e6'): return g(*[ell(dirx*(i*i*3.2+i*5),-i*9-3,3.5+i*2.9,3+i*2.5,c,round(.85-.13*i,2)) for i in range(n)][::-1],x=X,y=Y,s=s,id='ไอน้ำ')

# ---------- the track
class Track:
    BASE={'s':-13,'a':0,'f':13}
    def __init__(t,pts,k=1,water=None):
        t.k,t.water=k,water; P=[inv(*p) for p in smooth(pts,n=24)]; t.P=[P[0]]; t.S=[0]
        for q in P[1:]:
            t.S.append(t.S[-1]+math.dist(q,t.P[-1])); t.P.append(q)
        t.L=t.S[-1]; t.dev=[]; t.cuts=[]
    def at(t,s):
        s=max(0,min(t.L-.01,s)); i=max(1,next(j for j,v in enumerate(t.S) if v>s)); a,b=t.P[i-1],t.P[i]; q=(s-t.S[i-1])/(t.S[i]-t.S[i-1])
        A,B=t.P[max(0,i-3)],t.P[min(len(t.P)-1,i+3)]; m=math.dist(A,B); return (a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q),((B[0]-A[0])/m,(B[1]-A[1])/m)
    def near(t,X,Y): p=inv(X,Y); return min(range(len(t.P)),key=lambda i:math.dist(p,t.P[i]))
    def s_at(t,X,Y): return t.S[t.near(X,Y)]
    def side(t,s): d=t.at(s)[1]; return 1 if d[1]-d[0]>0 else -1      # which offset sign faces the viewer
    def split(t,line,s,off,half=60,ramp=70): t.dev.append((line,s,off*t.side(s),half,ramp))
    def off(t,line,s):
        o=t.BASE[line]*t.k
        for l,c,v,h,r in t.dev:
            if l==line:
                q=max(0,min(1,(h+r-abs(s-c))/r)); q=q*q*(3-2*q); o+=(v*t.k-o)*q
        return o
    def pt(t,s,off=0,z=0): (x,y),(a,b)=t.at(s); return iso(x+b*off,y-a*off,z)
    def ground(t,s,off=0): (x,y),(a,b)=t.at(s); return (x+b*off,y-a*off)
    def fr(t,s,line=None,off=None,k=1,**kw):
        o=t.off(line,s) if line else (off or 0); a,b=t.ground(s-4,t.off(line,s-4) if line else o),t.ground(s+4,t.off(line,s+4) if line else o); m=math.dist(a,b)
        return frame(t.ground(s,o),((b[0]-a[0])/m,(b[1]-a[1])/m),k,**kw)
    def ribbon(t,fo,w,fill,z=0,s0=0,s1=None,op=None,step=6):
        s1=s1 or t.L; n=max(2,int((s1-s0)/step)); S=[s0+(s1-s0)*i/n for i in range(n+1)]
        return path(d_of([t.pt(s,fo(s)+w/2,z) for s in S]+[t.pt(s,fo(s)-w/2,z) for s in S[::-1]]),fill,op=op)
    def clear(t,X,Y): p=inv(X,Y); return min(math.dist(p,q) for q in t.P[::3])
    def spans(t):
        out=[];on=None
        for i in range(int(t.L/4)):
            w=t.water and inside(*t.pt(i*4),t.water)
            if w and on is None: on=i*4
            if not w and on is not None: out.append((on-6,i*4+6)); on=None
        return out
    def draw(t,s0=0,s1=None):
        k=t.k; s1=s1 or t.L; o=''; F={l:(lambda s,l=l:t.off(l,s)) for l in 'saf'}; br=t.spans()
        for a,b in br:
            sd=t.side((a+b)/2); w=31*k
            o+=t.ribbon(lambda s:sd*(w*.75),w*1.7,'#061826',-16,a,b,.4)
            n=max(2,round((b-a)/(34*k)))
            for i in range(1,n):
                for q in (-1,1): X,Y=t.pt(a+(b-a)*i/n,sd*w*.62*q,-4); o+=rect(X-3.4*k,Y,6.8*k,15*k,'#4d6b74')+rect(X,Y,3.4*k,15*k,'#2a4654')+ell(X,Y+15*k,7*k,2.6*k,'#0a2638',.5)
            o+=t.ribbon(lambda s:0,w*1.72,'#123040',-5,a,b)+t.ribbon(lambda s:0,w*1.72,'#35586a',1,a,b)
        for l in 'saf': o+=t.ribbon(F[l],17*k,'#0b2536',-3*k,s0,s1)
        for l in 'saf': o+=t.ribbon(F[l],16*k,'#3a5a68',1,s0,s1)
        for l in 'saf': o+=t.ribbon(F[l],8.6*k,LC[l],1.5,s0,s1)
        for l in 'saf':
            d=''; s=s0+3
            while s<s1: a,b=t.pt(s,F[l](s)-5.6*k,2),t.pt(s,F[l](s)+5.6*k,2); d+=f'M{f(a[0])} {f(a[1])}L{f(b[0])} {f(b[1])}'; s+=8*k
            o+=path(d,stroke='#1a3546',sw=1.7*k,op=.62,cap='butt')
            for e in (-3.4,3.4): o+=t.ribbon(lambda s:F[l](s)+e*k,1.15*k,'#f7efe0',2.6,s0,s1)
        for a,b in br: o+=t.truss(a,b)
        return g(o,id='ราง 3 สาย')
    def truss(t,a,b):
        k=t.k; n=max(1,round((b-a)/(72*k))); o=''
        for q,c,sw in ((-1,'#24485a',1.8),(1,'#7f9ea6',2.4)):
            off=t.side((a+b)/2)*q*27*k; d='';top='';lp=''
            for i in range(n):
                A,B=a+(b-a)*i/n,a+(b-a)*(i+1)/n; pr=None; m=8
                for j in range(m+1):
                    s=A+(B-A)*j/m; z=(4+22*math.sin(math.pi*j/m))*k; u,v=t.pt(s,off,1),t.pt(s,off,z)
                    top+=('M' if j==0 else 'L')+f'{f(v[0])} {f(v[1])}'; d+=f'M{f(u[0])} {f(u[1])}L{f(v[0])} {f(v[1])}'
                    if pr and 0<j<m: d+=f'L{f(pr[0])} {f(pr[1])}'
                    pr=u
                if q>0: X,Y=t.pt((A+B)/2,off,27*k); lp+=glow(X,Y,13*k,.8)+ell(X,Y,2*k,None,'#fff0c4')
            o+=path(d,stroke=c,sw=sw*.5*k)+path(top,stroke=c,sw=sw*k)+t.ribbon(lambda s:off,2*k,c,2,a,b)+lp
        return o
    def portal(t,s,w=29,h=38,depth=12):
        p=t.fr(s,off=0,k=t.k); A=lambda q,e=0:arch(w+e,0,h*.42+e*.2,h+e,14); o=tube(p,A(0,6),-depth,2,'#6f8f92','#8fa9a6')
        d=path(d_of([p(2.1,*a) for a in arch(w,0,h*.42,h,14)]),'#081a28')
        for i in range(11):       # voussoirs
            a=math.pi*i/10; f1,f2=(w*math.cos(a),h*.42+h*.58*math.sin(a)),((w+6)*math.cos(a),h*.42+1.2+(h*.58+4.8)*math.sin(a)); u,v=p(2.2,*f1),p(2.2,*f2); d+=path(f'M{f(u[0])} {f(u[1])}L{f(v[0])} {f(v[1])}',stroke='#4d6b74',sw=1.1)
        X,Y=p(3,0,h+1.5); return o+d+glow(X,Y,18*t.k,.9)+ell(X,Y,2.6*t.k,None,'#fff0c4')
    def platform(t,s,off,L=60,w=15,c='#a9bdb8',near=1):
        sd=t.side(s)*near; S=[s-L/2+L*i/10 for i in range(11)]; a,b=sd*off,sd*(off+w)
        z=5; top=[t.pt(q,a,z) for q in S]+[t.pt(q,b,z) for q in S[::-1]]; low=[t.pt(q,b,z) for q in S]+[t.pt(q,b,-2) for q in S[::-1]]
        e=[[t.pt(q,a,-2),t.pt(q,b,-2),t.pt(q,b,z),t.pt(q,a,z)] for q in (S[0],S[-1])]; cc=mix(c,'#1f4a63',.3)
        return poly(e[0],dark(cc,.35,'#0b2133'))+poly(e[1],dark(cc,.35,'#0b2133'))+poly(low,dark(cc,.45,'#0b2133'))+poly(top,cc)+path(d_of([t.pt(q,a+sd*2,z+.3) for q in S],False),stroke=LC['a'],sw=1.6,dash='4 3',cap='butt')
    def train(t,s,line='f',k=1.2,cars='fas',gap=2.5,ku=1,kz=1,seed=5,open_=0):
        """Nose of the engine at arclength s, moving toward larger s."""
        out=[]; c=s-24*k*ku; out.append((c,None)); c-=(42*ku+gap)*k
        for l in cars: out.append((c,l)); c-=(40*ku+gap)*k
        o=''
        for i,(q,l) in enumerate(sorted(out,key=lambda e:e[0])):
            p=t.fr(q,line,k=k,ku=ku,kz=kz); o+=car(p,LC[l],seed+i,open_) if l else engine(p)
        return o
def sign(X,Y,name,month,line,big=False,post=26,w=None):
    """Station sign; X,Y is the foot of the post."""
    if big:
        w=w or 158; h=62; t=Y-post-h
        return g(path(f'M{X-w*.3} {Y}V{t+h}M{X+w*.3} {Y}V{t+h}',stroke='#0b2234',sw=4),rect(X-w/2,t,w,h,OFF,10),rect(X-w/2,t+h-9,w,9,LC[line],4),rect(X-w/2,t+h-9,w,5,LC[line]),T(X,t+30,name,23,INK,800,'middle'),T(X,t+48,month,14,'#33505f',600,'middle'),id='ป้าย '+name)
    w=w or max(textw(name,16),textw(month,13))*.9+38; h=42; t=Y-post-h
    return g(path(f'M{f(X)} {f(Y)}V{f(t+h)}',stroke='#0b2234',sw=3),ell(X,Y,6,2.4,'#071a29',.5),rect(X-w/2,t,w,h,PANEL,8,LC[line],1.6),ell(X-w/2+13,t+h/2,4.5,None,PANEL,None,LC[line],3),T(X-w/2+24,t+18,name,16,OFF,700),T(X-w/2+24,t+34,month,13,MUTE,400),id='ป้าย '+name)

# ---------- scene helpers
class Scene:
    def __init__(s): s.it=[]
    def add(s,Y,*a): s.it.append((Y,''.join(a)))
    def out(s): return ''.join(a for _,a in sorted(s.it,key=lambda e:e[0]))
def water(pts,id,drop=7,refl=()):
    P=smooth(pts,True); o=lgrad(id+'g',[(0,'#c98a72'),(.16,'#4f8a94'),(.5,'#2a6f86'),(1,'#1b5068')])+path(d_of(P),'#0c2a3a')
    R=random.Random(len(pts)); xs=[p[0] for p in P]; ys=[p[1] for p in P]; rip=''
    for _ in range(int((max(xs)-min(xs))*(max(ys)-min(ys))/900)):
        x,y=R.uniform(min(xs),max(xs)),R.uniform(min(ys),max(ys)); L=R.uniform(6,22)
        if inside(x,y,P) and inside(x+L,y,P): rip+=f'M{f(x)} {f(y)}h{f(L)}'
    return P,o+clip(id+'c',path(d_of(P),'#000'),g(path(d_of(P),f'url(#{id}g)'),y=drop),path(rip,stroke='#cfeaf0',sw=1.3,op=.32),*[''.join(rect(x-w/2+(i%2)*2,y+i*6,w*(1-i*.1),2.2,WARM,1.1,op=round(.75-.1*i,2)) for i in range(n)) for x,y,w,n in refl])+path(d_of(P),stroke='#5f9f98',sw=1.4,op=.6)
def scatter(sc,tk,box,n,seed,W=(),avoid=(),s=(.7,1.15),kinds='ttp',far=None):
    R=random.Random(seed); x0,y0,x1,y1=box; done=[]
    for _ in range(n*9):
        if len(done)>=n: break
        x,y=R.uniform(x0,x1),R.uniform(y0,y1)
        if tk.clear(x,y)<33*tk.k+6 or any(inside(x,y,w) or inside(x,y+9,w) or inside(x+9,y,w) or inside(x-9,y,w) for w in W) or any(a<x<c and b<y<d for a,b,c,d in avoid) or any(abs(x-a)<11 and abs(y-b)<6 for a,b in done): continue
        done.append((x,y)); sc.add(y,tr(x,y,R.uniform(*s),R.choice(kinds),R.choice(('#3f9a78','#2f8570','#4ca884','#2b7a68'))))
def sky(w,h,id,sx): return lgrad(id+'sky',[(0,'#0e2238'),(.42,'#1f4a63'),(.66,'#8a7470'),(.84,SUN),(1,'#ffbe80')])+rect(0,0,w,h,f'url(#{id}sky)')+glow(sx,h-6,w*.24,.55,'#ffb878',h*.55)+stars(w,h*.62,70)
def ridge(w,y,amp,c,seed,step=70,lit=0):
    R=random.Random(seed); P=[(-60,y)]
    x=-60
    while x<w+60: P.append((x,y-R.uniform(.25,1)*amp)); x+=step*R.uniform(.6,1.3)
    S=smooth(P+[(w+60,y)],n=8); return path(d_of(S+[(w+60,y+90),(-60,y+90)]),c)+(path(d_of(S,False),stroke=SUN,sw=1.4,op=lit) if lit else '')
def blob(X,Y,rx,ry,c,seed=1,h=0,op=None):
    R=random.Random(seed); a,b=R.uniform(0,6),R.uniform(0,6); P=[(X+rx*math.cos(q)*(1+.12*math.sin(2*q+a)+.07*math.sin(3*q+b)),Y+ry*math.sin(q)*(1+.12*math.sin(2*q+a)+.07*math.sin(3*q+b))) for q in [math.tau*i/40 for i in range(40)]]
    return (path(d_of([(x,y+h) for x,y in P]),dark(c,.45,'#0b2133'),op=op) if h else '')+path(d_of(P),c,op=op)

# ---------- UI bits
PEOPLE=[('#f2c19a','#3a2a2a',LC['f'],'#ffd9d2'),('#e0a57c','#1f1a24',LC['s'],'#cdeefb'),('#f5cfae','#6b3f2a','#7fd0a8','#d5f0e2'),('#d99a6e','#2b2430',LC['a'],'#ffeec4')]
def faces(x,y,r,pre,ring=PANEL,step=None): return g(*[avatar(x+i*(step or r*1.55),y,r,*q,ring,f'{pre}{i}') for i,q in enumerate(PEOPLE)],id='เพื่อนร่วมทริป')
def bullet(x,y,l,w=26):
    """Metro-style line badge: a bar with a station ring."""
    if l=='all': return ''.join(rect(x,y-6+i*4.6,w,3,LC[c],1.5) for i,c in enumerate('fas'))
    return rect(x,y-2.5,w,5,LC[l],2.5)+ell(x+w/2,y,5,None,PANEL,None,LC[l],3)
def minimap(x,y,w,h,pre,cur='เชียงใหม่'):
    k=min((w-28)/8.6,(h-56)/15.2); ox=x+w/2-k*101.3; q=lambda lo,la:(ox+lo*k,y+14+(20.6-la)*k*1.02); P=[q(*p) for p in TH]
    o=rect(x,y,w,h,PANEL,14,'#2f5670',1)+path(d_of([(a,b+3) for a,b in P]),'#0b2234')+path(d_of(P),HILL[1],'#6fb7a2',1)
    trip={'น่าน':'s','กระบี่':'a','เกาะช้าง':'f','เขาใหญ่':'a','อยุธยา':'a','ภูเก็ต':'f','เลย':'s','กรุงเทพ':'f'}
    for n,l in trip.items(): X,Y=q(*PLACES[n]); o+=ell(X,Y,2.8,None,LC[l],None,PANEL,1)
    X,Y=q(*PLACES[cur]); o+=glow(X,Y,18,.9)+ell(X,Y,5.5,None,OFF)+ell(X,Y,3.6,None,LC['f'])
    return g(o,T(x+w/2,y+h-14,cur,14,OFF,700,'middle'),id='แผนที่ย่อ')
def plus(x,y,r,c,sw=3): return path(f'M{x-r} {y}H{x+r}M{x} {y-r}V{y+r}',stroke=c,sw=sw)
def chev(x,y,c=OFF,d=1,s=5): return path(f'M{x-s*.5*d} {y-s}L{x+s*.5*d} {y}L{x-s*.5*d} {y+s}',stroke=c,sw=2.2)
def logo(x,y,s=1): return g(rect(0,0,40,40,PANEL,12,'#2f5670',1),path('M8 27C16 27 14 13 22 13H32',stroke=LC['f'],sw=4),path('M8 32C20 32 18 19 26 19H32',stroke=LC['s'],sw=4),ell(31,16,5,None,OFF,None,INK,2.5),x=x,y=y,s=s)

# ---------- 1. desktop
DP=[(1350,128),(1205,206),(1085,266),(960,336),(845,404),(735,432),(610,408),(490,376),(350,366),(225,398),(165,464),(230,532),(400,560),(620,548),(820,552),(975,580),(1040,632),(965,678),(790,686),(570,668),(350,680),(130,716),(-70,776)]
def desktop():
    W,H=1280,800; b=sky(W,205,'d',560)+glow(560,150,90,.9,'#ffe0a8')+ell(560,150,24,None,'#ffe6b8')+strato(500,92,170,'#ffb48a',.35)+strato(760,62,130,'#e79a86',.25)+strato(300,130,120,'#ffc79a',.3)+strato(1010,112,110,'#e79a86',.22)
    b+=birds(640,118)+ridge(W,192,44,'#3a5c69',4,110,.5)+ridge(W,212,40,'#26545f',9,80,.45)
    b+=lgrad('dgr',[(0,'#2c6469'),(.35,'#235a60'),(1,'#17434f')])+rect(0,224,W,H-224,'url(#dgr)')+ridge(W,226,20,'#2c6469',12,60)
    for X,Y,rx,ry,c,sd in ((620,300,330,60,'#2f7069',1),(1180,380,210,90,'#2a6a66',2),(80,560,190,90,'#2b6b68',3),(520,612,170,34,'#33776f',4),(840,630,190,40,'#33776f',5),(1010,480,150,46,'#357c72',6),(560,740,420,60,'#256060',7),(1180,700,170,90,'#256060',8),(120,350,200,60,'#2a6a66',9),(700,335,120,28,'#3f8a78',10)): b+=blob(X,Y,rx,ry,c,sd,5)
    lag=[(268,438),(330,404),(450,414),(560,446),(700,474),(850,468),(905,494),(850,522),(700,514),(560,520),(470,528),(462,570),(500,610),(590,626),(668,650),(700,690),(720,820),(560,820),(590,700),(520,650),(400,612),(352,570),(350,525),(280,500)]
    P,ws=water(lag,'dw',7,[(420,592,5,5),(372,585,5,4),(655,690,5,5),(655,488,4,4),(330,470,5,4),(800,488,4,4)]); b+=ws
    b+=blob(738,494,62,15,'#d9b98a',3,4)+blob(738,490,48,11,'#3f8a78',3)            # เกาะช้าง island
    t=Track(DP,1,P); s=t.s_at
    a_cm,a_nn,a_kb,a_kc,a_ky,a_ay=s(900,370),s(490,376),s(190,500),s(740,549),s(850,684),s(330,682)
    t.split('f',a_cm,34,115,80); t.split('s',a_nn,-34,40,70); t.split('a',a_kb,-34,18,105); t.split('f',a_kc,-36,40,80); t.split('a',a_ky,-36,40,80); t.split('a',a_ay,-36,40,80)
    sc=Scene()
    # upper right: tunnel mountain, new-station
    sc.add(236,peak(1010,226,95,92,'#2f6d70',3,.35)); sc.add(233,peak(1250,216,80,70,'#2a6168',8,.2))
    sc.add(276,shade(1105,258,95,.35),peak(1118,250,88,118,'#3a7d78',5,.5),peak(1170,262,46,58,'#33706f',6,.3))
    s0=s(1050,286); b_port=t.portal(s0)
    # Chiang Mai
    sc.add(262,shade(765,262,110,.35),mound(760,268,118,64,'#347a6d',.4))
    sc.add(263,*[ell(782+i*7-(i%2)*2,216+i*7.6,2,None,WARM)+glow(782+i*7,216+i*7.6,7,.6) for i in range(8)])
    sc.add(264,goldchedi(757,212,1.05)); 
    for X,Y,q in ((681,262,.9),(703,240,.85),(717,266,1),(807,222,.75),(836,240,.85),(735,238,.8)): sc.add(Y+30,tr(X,Y,q,'p'))
    sc.add(312,viharn(786,318,1.25)); sc.add(318,house(716,316,.9,'#8d5a4a')); sc.add(330,house(708,362,.9,'#b8674d'))
    st=t.platform(a_cm-5,46,150,20)+t.platform(a_cm-5,-28,120,14)
    # Nan
    sc.add(300,terrace(566,300,88,5,9,'#3f8a78',4)); sc.add(302,terrace(654,322,40,4,7,'#38806f',7)); sc.add(330,viharn(482,306,.8,'#7a4a3e'))
    for X,Y in ((600,354),(436,300),(690,390)): sc.add(Y,tr(X,Y,.8,'t'))
    sc.add(338,house(630,358,.7)); sc.add(329,t.platform(a_nn,48,62,13,near=-1))
    # Krabi
    sc.add(468,karst(330,462,.95,1)); sc.add(486,karst(296,474,.62,4)); sc.add(470,karst(372,452,.6,3)); sc.add(492,longtail(400,482,.75)); sc.add(500,longtail(560,490,.62,'#8a5a8a' if 0 else '#4f9aa0',-1))
    sc.add(500,t.platform(a_kb,46,54,13,near=-1))
    # Koh Chang
    sc.add(489,palm_group(702,488)); sc.add(490,palm_group(782,489)); sc.add(494,elephant(742,496,.9)); sc.add(486,mound(742,484,32,24,'#2f7a66',.4)); sc.add(496,longtail(842,496,.6)); sc.add(495,t.platform(a_kc,48,66,13,near=-1))
    # Khao Yai
    for X,Y,q,a in ((866,618,.55,10),(906,612,.62,50),(946,622,.55,80)): sc.add(Y,turbine(X,Y,q,a))
    sc.add(618,mound(890,618,84,26,'#3f8a78',.3)); sc.add(646,elephant(902,634,.75,-1)); sc.add(648,elephant(868,632,.5,-1)); sc.add(645,t.platform(a_ky,48,62,13,near=-1))
    sc.add(655,shade(1080,630,95,.4),peak(1050,612,62,66,'#33706f',13,.35),peak(1098,628,84,112,'#3a7d78',11,.45))
    # Ayutthaya
    for X,Y,q in ((292,630,.68),(338,640,.8),(252,622,.55)): sc.add(Y,goldchedi(X,Y,q,'#c98a63','#b57a5c',.18))
    sc.add(647,t.platform(a_ay,48,64,13,near=-1))
    # life
    for X,Y,q,r in ((1010,440,.85,'#c2604a'),(1052,462,.9,'#8d5a4a'),(975,470,.8,'#b8674d'),(1100,440,.8,'#c2604a'),(700,618,.7,'#8d5a4a'),(738,628,.7,'#c2604a'),(90,560,.8,'#c2604a'),(60,590,.8,'#8d5a4a'),(130,590,.75,'#b8674d'),(1180,372,.8,'#8d5a4a'),(1220,392,.8,'#c2604a'),(60,372,.75,'#c2604a')): sc.add(Y,house(X,Y,q,r))
    signs=((560,452),(330,420),(700,600),(780,640),(260,720))
    av=[(346,290,450,360),(690,190,1030,470),(950,300,1160,420),(395,240,660,362),(30,480,120,620),(640,440,860,525),(760,590,950,660),(215,575,470,672),(700,600,830,665),(1000,410,1120,480),(1150,330,1250,420),(24,335,100,390),(1010,540,1170,640)]
    scatter(sc,t,(0,300,W,H-10),165,7,(P,),av); scatter(sc,t,(330,240,1280,300),46,5,(P,),av+[(1000,150,1280,300)],(.45,.7),'pt')
    for X,Y in ((672,470),(960,448),(1140,470),(560,585),(740,590),(250,585)): sc.add(Y,lamp(X,Y,.9))
    b+=g(*[a for y,a in sorted(sc.it,key=lambda e:e[0]) if y<283],id='ภูเขาไกล')
    # the track, future part dashed
    b+=g(t.draw(s0-6),*[t.ribbon(lambda q,l=l:t.off(l,q),8,LC[l],1,s0-300+i*16,s0-300+i*16+9,.7) for l in 'saf' for i in range(18) if inside(*t.pt(s0-300+i*16),[(1140,0),(1280,0),(1280,400),(1140,400)])],id='รางรถไฟ')
    b+=st+b_port
    b+=g(*[a for y,a in sorted(sc.it,key=lambda e:e[0]) if y>=283 and y<=378],id='สถานีแถวบน')
    nose=s(836,406); q=t.fr(nose-36,'f',k=1.5)
    b+=sign(918,306,'เชียงใหม่','12-15 ธ.ค. 2568','f',True,24)
    b+=g(beam(q,80),t.train(nose,k=1.5),id='รถไฟ'); X,Y=q(16,0,31); b+=steam(X,Y-2,1.5)
    for i,u in enumerate((-46,-30,-8,8,24,42,56)): X,Y=t.pt(a_cm+u,53+(i%2)*6,5); b+=person(X,Y,1.05,(LC['f'],'#7fd0a8',LC['s'],LC['a'])[i%4],('#2b2430','#5a3a2a')[i%2],i in (2,5),'#c2483f' if i%3==0 else None)
    for u in (-68,66): X,Y=t.pt(a_cm+u,60,5); b+=lamp(X,Y,1.3)
    b+=g(*[a for y,a in sorted(sc.it,key=lambda e:e[0]) if y>378],id='ภูมิประเทศ')
    b+=t.portal(s(1022,655))
    for a in (a_nn,a_kb,a_kc,a_ky,a_ay):
        for u in (-22,24): X,Y=t.pt(a+u,-t.side(a)*55,5); b+=lamp(X,Y,.75)+(person(X+8,Y+1,.8,LC['s']) if u<0 else '')
    
    for X,Y,n,m,l in ((396,341,'น่าน','ก.ย. 2568','s'),(92,520,'กระบี่','เม.ย. 2568','a'),(652,512,'เกาะช้าง','มี.ค. 2568','f'),(762,650,'เขาใหญ่','ม.ค. 2568','a'),(424,642,'อยุธยา','ต.ค. 2567','a')): b+=sign(X,Y,n,m,l,post=14)
    for X,Y,q in ((700,176,.8),(742,140,.6),(880,172,.9),(916,128,.6),(664,226,.7),(838,112,.5),(958,196,.7)): b+=lantern(X,Y,q)
    b+=fireflies([(1120,492),(940,492),(690,585),(470,640),(140,640),(620,575),(1090,452),(80,520),(200,350),(900,530),(530,712),(1160,560)])
    # ---- UI
    b+=logo(24,20)+T(76,48,'Trip Tracker',22,OFF,800)
    sw=rect(352,18,664,48,PANEL,24,'#2f5670'); x=358
    for l,n,c,w in (('all','ทุกสาย','18 ทริป',160),('f','แก๊งเพื่อน','8 ทริป',172),('a','ครอบครัว','6 ทริป',164),('s','ส่วนตัว','4 ทริป',156)):
        if l=='all': sw+=rect(x,24,w,36,'#2b5670',18)
        sw+=bullet(x+14,42,l,20)+T(x+42,47.5,n,15,OFF,700)+T(x+w-12,47.5,c,13,OFF if l=='all' else MUTE,400,'end'); x+=w
    b+=g(sw,id='ตัวสลับสาย')
    # add trip as the next station under construction
    b+=g(t.platform(s(1205,206),-48,84,14),path('M1160 206V120M1250 158V120',stroke='#0b2234',sw=4),glow(1205,112,96,.5,ry=50),rect(1130,86,132,50,WARM,14),rect(1130,86,132,50,'none',14,'#fff0c4',2),ell(1154,111,11,None,INK),plus(1154,111,5,WARM,2.6),T(1172,117,'เพิ่มทริป',18,INK,800),id='ปุ่มเพิ่มทริป')
    # card
    cd=rect(24,84,296,234,PANEL,18,'#2f5670')+rect(24,100,5,78,LC['f'],2.5)
    cd+=T(44,112,'สถานีปัจจุบัน',14,MUTE,600)+T(44,149,'เชียงใหม่',30,OFF,800)+T(44,174,'หนาวแรกบนดอย',17,WARM,700)+T(44,197,'12-15 ธ.ค. 2568 กับแก๊งเพื่อน',14,OFF,400)
    cd+=faces(60,226,14,'dav')+T(152,231,'ไปด้วยกัน 4 คน',14,MUTE,400)+rect(40,254,264,48,WARM,14)+T(158,284,'เปิดบันทึกทริป',17,INK,800,'middle')+chev(228,278,INK)
    b+=g(cd,id='การ์ดสถานีปัจจุบัน')+minimap(1116,470,140,226,'dm')
    # year scrubber
    y=754; yr=rect(24,716,1232,68,PANEL,18,'#2f5670')
    yr+=path(''.join(f'M{x} {y-9}V{y+3}' for x in range(96,1190,9)),stroke='#3a5a68',sw=2.4,cap='butt')+path(f'M88 {y-6}H1192M88 {y}H1192',stroke=MUTE,sw=1.8)
    for x,n in ((104,'2566'),(464,'2567'),(824,'2568')): yr+=rect(x-1.5,y-16,3,26,OFF,1.5)+T(x+9,y+21,n,15,OFF,700)
    dots=[(140,'f'),(196,'a'),(250,'s'),(310,'f'),(356,'a'),(420,'f'),(500,'s'),(552,'f'),(604,'a'),(650,'f'),(690,'s'),(734,'a'),(780,'f'),(850,'a'),(908,'f'),(944,'a'),(1064,'s'),(1160,'f')]
    yr+=''.join(ell(x,y-3,6.5,None,PANEL,None,LC[l],3.5) for x,l in dots[:-1])+glow(1160,y-3,34,.8)+rect(1138,y-19,44,30,LC['f'],10)+rect(1143,y-14,9,9,WARM,2)+rect(1155.5,y-14,9,9,WARM,2)+rect(1168,y-14,9,9,WARM,2)+ell(1148,y+11,4,None,'#0b2234')+ell(1172,y+11,4,None,'#0b2234')
    b+=g(yr,chev(52,y-3,OFF,-1,7),chev(1226,y-3,'#6f8f9f',1,7),id='แถบเลื่อนปี')
    return b
def palm_group(X,Y): return tr(X,Y,.95,'m')+tr(X+13,Y+5,.75,'m')


# ---------- 2. mobile home: time runs top to bottom, scrolling drives the train into the past
def mobile_home():
    W,H=390,844; b=sky(W,212,'dh',120)+strato(90,150,90,'#ffb48a',.35)+strato(300,168,80,'#e79a86',.3)+glow(150,176,70,.8,'#ffe0a8')+ell(150,176,17,None,'#ffe6b8')
    b+=ridge(W,206,34,'#3a5c69',5,70,.5)+ridge(W,222,30,'#26545f',8,56,.4)+lgrad('dhg',[(0,'#2c6469'),(.4,'#235a60'),(1,'#17434f')])+rect(0,226,W,H-226,'url(#dhg)')+ridge(W,230,14,'#2c6469',3,50)
    for X,Y,rx,ry,c,sd in ((90,320,130,50,'#2f7069',1),(330,400,130,70,'#2a6a66',2),(190,470,120,34,'#33776f',4),(60,470,80,60,'#2a6a66',5),(330,640,110,60,'#2b6b68',7),(200,760,240,60,'#256060',8)): b+=blob(X,Y,rx,ry,c,sd,4)
    P,ws=water([(-20,548),(60,536),(140,544),(215,570),(236,600),(190,628),(100,634),(30,650),(-20,660)],'dhw',6,[(70,612,5,4),(180,600,4,4)]); b+=ws
    t=Track([(480,176),(400,216),(330,256),(240,308),(150,362),(78,418),(98,474),(200,502),(300,524),(350,572),(300,626),(190,654),(80,690),(20,740),(60,800),(160,860)],1,P); s=t.s_at
    a_c,a_n,a_k=s(212,324),s(206,503),s(215,650)
    t.split('f',a_c,28,95,60); t.split('s',a_n,-30,10,84); t.split('a',a_k,-32,20,60)
    sc=Scene(); sc.add(200,peak(262,216,60,60,'#2f6d70',3,.35)); sc.add(210,peak(372,232,70,96,'#3a7d78',5,.5))
    s0=s(338,250); port=t.portal(s0)
    sc.add(230,mound(74,262,84,46,'#347a6d',.4)); sc.add(231,goldchedi(66,222,.85)); sc.add(232,*[ell(88+i*6,228+i*7,1.8,None,WARM)+glow(88+i*6,228+i*7,6,.6) for i in range(6)])
    for X,Y,q in ((24,254,.7),(40,238,.65),(110,240,.65),(132,262,.7),(48,270,.8)): sc.add(Y+20,tr(X,Y,q,'p'))
    sc.add(290,viharn(128,292,1.0)); sc.add(300,house(66,312,.85,'#8d5a4a')); sc.add(320,house(36,340,.8))
    sc.add(455,terrace(196,452,44,4,7,'#3f8a78',4)); sc.add(468,viharn(136,458,.62,'#7a4a3e')); sc.add(480,t.platform(a_n,46,50,12,near=-1))
    sc.add(590,karst(66,590,.85,1)); sc.add(596,karst(34,600,.55,4)); sc.add(585,karst(104,580,.5,3)); sc.add(606,longtail(134,612,.7)); sc.add(622,t.platform(a_k,46,50,12,near=-1))
    for X,Y,q in ((352,470,.8),(310,452,.7),(30,440,.7),(372,520,.6)): sc.add(Y,house(X,Y,q,('#8d5a4a','#c2604a')[X%4>1]))
    scatter(sc,t,(0,300,W,700),62,11,(P,),[(0,210,240,345),(100,420,250,490),(205,300,390,440),(280,440,390,505),(20,560,130,610),(150,540,322,625),(90,330,200,425)],(.6,.95))
    for X,Y in ((282,470),(26,500),(366,610)): sc.add(Y,lamp(X,Y,.8))
    o=sorted(sc.it,key=lambda e:e[0]); b+=g(*[a for y,a in o if y<=320],id='สถานีเชียงใหม่')
    b+=t.draw(s0-6)+t.platform(a_c-6,44,132,18)+port
    q=t.fr(s(112,390)-32,'f',k=1.35); b+=g(beam(q,60),t.train(s(112,390),k=1.35),id='รถไฟ'); X,Y=q(16,0,31); b+=steam(X,Y-2,1.25)
    for i,u in enumerate((-44,-30,-14,2,18,32)): X,Y=t.pt(a_c+u,50+(i%2)*6,5); b+=person(X,Y,1,(LC['f'],'#7fd0a8',LC['s'],LC['a'])[i%4],('#2b2430','#5a3a2a')[i%2],i in (1,3),'#c2483f' if i%3==0 else None)
    for u in (-58,54): X,Y=t.pt(a_c+u,58,5); b+=lamp(X,Y,1.1)
    b+=g(*[a for y,a in o if y>320],id='ภูมิประเทศ')
    b+=sign(302,440,'เชียงใหม่','12-15 ธ.ค. 2568','f',True,16)+sign(338,490,'น่าน','ก.ย. 2568','s',post=12)+sign(218,602,'กระบี่','เม.ย. 2568','a',post=12)
    for X,Y,q in ((210,196,.7),(238,160,.5),(292,182,.6),(26,190,.6)): b+=lantern(X,Y,q)
    b+=fireflies([(40,520),(250,440),(360,440),(130,520),(300,585),(20,400)])
    # UI
    b+=statusbar(OFF,W,FN)+logo(16,52,.9)+T(62,77,'Trip Tracker',20,OFF,800)
    sw=rect(12,98,366,56,PANEL,18,'#2f5670'); x=16
    for l,n,c,w in (('all','ทุกสาย','18 ทริป',84),('f','แก๊งเพื่อน','8 ทริป',98),('a','ครอบครัว','6 ทริป',92),('s','ส่วนตัว','4 ทริป',84)):
        if l=='all': sw+=rect(x,102,w,48,'#2b5670',14)+''.join(rect(x+w/2-15+i*10,145,10,3,LC[q],0) for i,q in enumerate('fas'))
        else: sw+=rect(x+w/2-15,145,30,3,LC[l],1.5)
        sw+=T(x+w/2,121,n,15,OFF,700,'middle')+T(x+w/2,138,c,13,OFF if l=='all' else MUTE,400,'middle'); x+=w
    b+=g(sw,id='ตัวสลับสาย')
    y=676; bt=path(f'M0 {y+22}Q0 {y} 22 {y}H368Q390 {y} 390 {y+22}V844H0Z',PANEL)+path(f'M0 {y+22}Q0 {y} 22 {y}H368Q390 {y} 390 {y+22}',stroke='#2f5670',sw=1)
    k=3.5; Q=[(16+(lo-97.2)*k+7,y+12+(20.6-la)*k) for lo,la in TH]; bt+=rect(16,y+8,46,62,INK,10)+path(d_of(Q),HILL[1],'#6fb7a2',.8); lo,la=PLACES['เชียงใหม่']; X,Y=16+(lo-97.2)*k+7,y+12+(20.6-la)*k; bt+=glow(X,Y,11,.9)+ell(X,Y,3.6,None,OFF)+ell(X,Y,2.3,None,LC['f'])
    bt+=T(74,y+33,'หนาวแรกบนดอย',18,OFF,800)+T(74,y+56,'เชียงใหม่ 12-15 ธ.ค. 2568',14,MUTE,400)+rect(330,y+16,44,44,PANEL2,14)+chev(352,y+38,OFF,1,6)
    yy=y+112; bt+=path(''.join(f'M{x} {yy-8}V{yy+2}' for x in range(28,214,8)),stroke='#3a5a68',sw=2.2,cap='butt')+path(f'M22 {yy-5.5}H214M22 {yy-.5}H214',stroke=MUTE,sw=1.6)
    for x,n in ((28,'2566'),(82,'2567'),(136,'2568')): bt+=rect(x-1.2,yy-14,2.4,22,OFF,1.2)+T(x+5,yy+20,n,13,OFF,600)
    bt+=glow(198,yy-3,24,.8)+rect(182,yy-17,32,25,LC['f'],8)+''.join(rect(186+i*8.6,yy-12,6,7,WARM,1.5) for i in range(3))+ell(190,yy+8,3.4,None,INK)+ell(206,yy+8,3.4,None,INK)
    bt+=rect(232,y+84,142,52,WARM,16)+ell(256,y+110,11,None,INK)+plus(256,y+110,5,WARM,2.6)+T(274,y+116,'เพิ่มทริป',18,INK,800)+homebar(OFF,W,H)
    return b+g(bt,id='แผงล่าง')

# ---------- little scenes used as photos
def photo(kind,w,h,id):
    b=lgrad(id+'s',{'fog':[(0,'#35617c'),(.6,SUN),(1,'#ffd9a0')],'camp':[(0,'#0e2238'),(1,'#2f6d70')],'walk':[(0,'#0e2238'),(1,'#5b5560')]}[kind])+rect(0,0,w,h,f'url(#{id}s)')
    if kind=='fog':
        b+=ell(w*.62,h*.42,w*.07,None,'#fff0c4')+glow(w*.62,h*.42,w*.3,.9,'#ffe0a8')+peak(w*.2,h*.78,w*.34,h*.42,'#3b6c7c',2,.4)+peak(w*.86,h*.8,w*.3,h*.34,'#35617c',4,.4)
        b+=''.join(ell(w*x,h*y,w*r,h*.1,'#f2e6dc',o) for x,y,r,o in ((.15,.72,.3,.8),(.55,.7,.34,.7),(.9,.75,.3,.85),(.35,.82,.4,.95),(.8,.86,.4,.95),(.1,.9,.3,.95)))
        b+=path(f'M0 {h}V{h*.9}Q{w*.4} {h*.8} {w} {h*.93}V{h}Z','#1d4f5c')+''.join(person(w*(.3+i*.09),h*.93,h/118,q[2],q[1],i==1) for i,q in enumerate(PEOPLE))
    if kind=='camp':
        b+=stars(w,h*.6,16,5)+peak(w*.75,h*.72,w*.4,h*.45,'#2f6d70',6,.2)+path(f'M0 {h}V{h*.7}Q{w*.5} {h*.6} {w} {h*.72}V{h}Z',HILL[1])+glow(w*.42,h*.78,w*.4,.8)+g(tent(0,0,0,1,LC['f']),x=w*.4,y=h*.84,s=h/62)+g(pine(0,0),x=w*.8,y=h*.86,s=h/70)+ell(w*.66,h*.88,2.4,None,WARM)
    if kind=='walk':
        for i,c in enumerate((LC['f'],LC['s'],LC['a'])): x=w*(.04+i*.33); b+=rect(x,h*.44,w*.27,h*.34,'#20384a')+rect(x+3,h*.5,w*.27-6,h*.17,WARM,1)+path(f'M{x-3} {h*.44}L{x+3} {h*.27}H{x+w*.27-3}L{x+w*.27+3} {h*.44}Z',c)
        b+=rect(0,h*.78,w,h*.22,'#33505f')+path(f'M0 {h*.1}Q{w*.5} {h*.3} {w} {h*.08}',stroke=INK,sw=1)+''.join(glow(w*x,h*y,9,.9)+ell(w*x,h*y,2,None,'#fff0c4') for x,y in ((.12,.16),(.3,.2),(.5,.21),(.7,.18),(.88,.14)))+''.join(person(w*x,h*.94,h/62,c) for x,c in ((.3,LC['s']),(.5,LC['f']),(.74,'#7fd0a8')))
    return b

# ---------- 3. mobile trip: looking out of the train window, journal as a ticket
def mobile_trip():
    W,H=390,844; b=lgrad('dtw',[(0,'#21506a'),(1,'#16364e')])+rect(0,0,W,H,'url(#dtw)')+''.join(rect(x,0,1.5,340,'#0e2a3e',op=.55) for x in range(18,390,44))
    wx,wy,ww,wh=22,60,346,240
    v=sky(ww,132,'dt',250)+glow(236,102,70,.9,'#ffe0a8')+ell(236,102,18,None,'#ffe6b8')+strato(150,52,90,'#ffb48a',.35)+strato(270,68,70,'#e79a86',.3)
    v+=ridge(ww,126,40,'#3a5c69',5,70,.5)+peak(306,150,70,86,'#3a7d78',5,.5)+peak(250,152,44,48,'#2f6d70',3,.35)+''.join(ell(x,y,r,9,'#dfe9e6',o) for x,y,r,o in ((230,148,70,.28),(320,142,60,.3),(20,132,60,.25)))+rect(0,148,ww,140,'#265d63')
    v+=blob(120,190,150,40,'#2f7069',1)+mound(104,166,96,62,'#347a6d',.4)+''.join(tr(X,Y,q,'p') for X,Y,q in ((44,146,.8),(66,130,.7),(142,128,.7),(168,152,.85)))+goldchedi(100,116,1.05)+''.join(ell(126+i*7,122+i*7.4,2,None,WARM)+glow(126+i*7,122+i*7.4,7,.6) for i in range(8))
    v+=viharn(66,196,1.05)+house(268,186,.95,'#8d5a4a')+house(316,200,.9)+tr(228,180,.9)+tr(334,176,.9,'p')+tr(16,214,1)
    v+=rect(0,216,ww,40,'#8fa9a6')+rect(0,216,ww,2.5,'#b9cbc6')+path(f'M0 232H{ww}',stroke=LC['a'],sw=3,dash='10 6',cap='butt')
    v+=sign(190,226,'เชียงใหม่','12-15 ธ.ค. 2568','f',True,16,150)+lamp(24,228,1.7)+lamp(326,228,1.7)
    v+=''.join(person(x,229+(i%2)*3,1.75,q[2],q[1],i in (0,2),'#c2483f' if i==1 else None) for i,(x,q) in enumerate(zip((52,80,284,304),PEOPLE)))
    for X,Y,q in ((36,60,.8),(170,48,.7),(208,84,.5),(306,38,.8),(142,84,.5)): v+=lantern(X,Y,q)
    b+=glow(195,180,250,.35)+rect(wx-9,wy-9,ww+18,wh+18,'#c99a55',36)+rect(wx-9,wy-9,ww+18,wh+18,'none',36,WARM,1.5)+rect(wx-3,wy-3,ww+6,wh+6,'#0b2234',31)
    b+=clip('dtc',rect(wx,wy,ww,wh,'#000',28),g(v,x=wx,y=wy),path(f'M{wx+200} {wy}L{wx+120} {wy+wh}H{wx+150}L{wx+230} {wy}ZM{wx+244} {wy}L{wx+164} {wy+wh}H{wx+172}L{wx+252} {wy}Z','#ffffff',op=.07),
        *[path(f'M{x} {wy}V{wy+wh}Q{x+q*18} {wy+wh*.72} {x+q*30} {wy+wh*.44}Q{x+q*48} {wy+wh*.2} {x+q*52} {wy}Z',LC['f'])+''.join(path(f'M{x+q*a} {wy}Q{x+q*a*.8} {wy+90} {x+q*a*.25} {wy+wh*.62}',stroke='#c2483f',sw=2,op=.7) for a in (14,28,41))+path(f'M{x} {wy+wh*.47}Q{x+q*18} {wy+wh*.5} {x+q*31} {wy+wh*.43}',stroke=WARM,sw=4) for x,q in ((wx,1),(wx+ww,-1))])
    b+=rect(0,wy+wh+7,W,13,'#c99a55',4)+rect(0,wy+wh+7,W,3,WARM,1.5)+rect(0,wy+wh+20,W,6,'#0b2234',op=.5)
    b+=statusbar(OFF,W,FN)
    for x,ic in ((44,chev(43,82+4,OFF,-1,7)),(346,''.join(ell(346+i*6,86,2,None,OFF) for i in (-1,0,1)))): b+=ell(x,86,22,None,PANEL,None,'#2f5670',1)+ic
    # ticket
    y0=334; P='#f2f7f5'; y1,y2=448,758; R=10
    d=f'M32 {y0}H358Q374 {y0} 374 {y0+16}V{y1-R}A{R} {R} 0 0 0 374 {y1+R}V{y2-R}A{R} {R} 0 0 0 374 {y2+R}V808Q374 824 358 824H32Q16 824 16 808V{y2+R}A{R} {R} 0 0 0 16 {y2-R}V{y1+R}A{R} {R} 0 0 0 16 {y1-R}V{y0+16}Q16 {y0} 32 {y0}Z'
    SUB='#3f5c6b'; tk=path(d,P)+path(f'M36 {y1}H354M36 {y2}H354',stroke='#9db4bb',sw=2,dash='1 7')
    tk+=rect(36,y0+22,26,5,'#e4604e',2.5)+ell(49,y0+24.5,5,None,P,None,'#e4604e',3)+T(70,y0+30,'สายแก๊งเพื่อน',14,INK,700)+T(354,y0+30,'12-15 ธ.ค. 2568',14,SUB,600,'end')
    tk+=T(36,y0+66,'หนาวแรกบนดอย',27,INK,800)+T(36,y0+92,'สถานีเชียงใหม่ ไปด้วยกัน 4 คน',14,SUB,400)+faces(264,y0+80,15,'dtv',P,24)
    ry=y1+30; tk+=path(f'M72 {ry}H318',stroke='#e4604e',sw=5)+path(''.join(f'M{x} {ry-4}V{ry+4}' for x in range(88,310,9)),stroke=P,sw=1.6,op=.8)
    for x,n,dd in ((72,'ดอยสุเทพ','12 ธ.ค.'),(195,'ม่อนแจ่ม','13 ธ.ค.'),(318,'ถนนคนเดิน','14 ธ.ค.')): tk+=ell(x,ry,8,None,P,None,'#e4604e',4)+T(x,ry+29,n,15,INK,700,'middle')+T(x,ry+47,dd,13,SUB,400,'middle')
    tk+=lines(36,y1+110,['ตื่นตีห้าไปดูทะเลหมอก หนาวจนมือชา','แต่คุ้มมาก'],16,1.5,fill=INK,font=FN,w=400)
    py=y1+152
    for i,(kd,x,yy,w,h) in enumerate((('fog',36,py,204,142),('camp',248,py,106,67),('walk',248,py+75,106,67))): tk+=clip(f'dtp{i}',rect(x,yy,w,h,'#000',10),g(photo(kd,w,h,f'dtp{i}'),x=x,y=yy))
    tk+=T(36,y2+30,'สถานีถัดไป',13,SUB,400)+T(36,y2+52,'น่าน',18,INK,800)+T(80,y2+52,'ก.ย. 2568',14,SUB,400)+rect(222,y2+11,136,46,PANEL,14)+T(248,y2+40,'ออกเดินทาง',15,OFF,700)+chev(342,y2+34,WARM)
    return b+g(tk,id='ตั๋วบันทึกการเดินทาง')+homebar(OFF,W,H)

# ---------- 4. motion storyboard: arriving at a station
def stage(i):
    w,h=296,236; b=sky(w,88,f'dm{i}',70)+glow(70,66,50,.8,'#ffe0a8')+ell(70,66,13,None,'#ffe6b8')+ridge(w,82,22,'#3a5c69',5,60,.5)+rect(0,84,w,h,'#235a60')+ridge(w,94,12,'#2c6469',3,60)
    b+=peak(262,96,64,66,'#3a7d78',5,.5)+blob(120,130,120,34,'#2f7069',1,3)+blob(250,230,90,40,'#2f7069',4,3)
    on=i>=2; hs=viharn(172,112,.92)
    if not on: hs=re.sub(r'<ellipse[^>]*fill="#ffd27a"[^>]*/>','',hs).replace(WARM,'#3d5560').replace('#ffb765','#34495a')
    b+=''.join(tr(X,Y,q,k) for X,Y,q,k in ((20,118,.7,'p'),(222,104,.6,'t'),(120,104,.6,'p')))+hs
    t=Track([(420,20),(330,72),(150,176),(60,228),(-60,297)],1.05); s=t.s_at; b+=t.draw()+t.platform(s(168,166),24,196,24)
    lampf=lambda X,Y,z:lamp(X,Y,z) if on else path(f'M{X} {Y}V{Y-17*z}',stroke='#0b2234',sw=1.6*z)+ell(X,Y-19*z,2.8*z,3.2*z,'#5f7f88')
    # sign
    sx,ft=80,164; pn=lambda y,h,c,o=None:rect(sx-56,y,112,h,c,8,op=o)
    b+=path(f'M{sx-34} {ft}V104M{sx+34} {ft}V104',stroke='#0b2234',sw=3.4)
    if i<3: b+=pn(100,46,PANEL)+rect(sx-56,100,112,46,'none',8,'#5f7f88',1.5)+''.join(ell(sx-16+j*16,123,3,None,'#5f7f88') for j in range(3))
    else: b+=glow(sx,122,80,.7)+poly([(sx-50,100),(sx+50,100),(sx+60,88),(sx-60,88)],WARM,op=.35)+poly([(sx-46,97),(sx+46,97),(sx+52,80),(sx-52,80)],WARM,op=.2)+pn(100,46,OFF)+rect(sx-56,138,112,8,LC['f'],4)+T(sx,127,'เชียงใหม่',21,INK,800,'middle')+path(f'M{sx+62} 96Q{sx+76} 116 {sx+64} 138M{sx+64} 138l9 -4M{sx+64} 138l-2 -10M{sx-62} 96Q{sx-76} 116 {sx-64} 138',stroke=WARM,sw=2.4)
    nose=(s(150,176),s(84,214),s(92,209),s(92,209))[i]; ku,kz,gap=((1.14,.94,5),(.8,1.14,.2),(1,1,2.5),(1,1,2.5))[i]; K=1.36
    if i==0:
        for q,o in ((46,.16),(24,.3)): b+=g(t.train(nose-q,k=K,ku=ku,kz=kz,gap=gap),op=o)
    p=t.fr(nose-32*ku,'f',k=K,ku=ku,kz=kz); b+=beam(p,(90,44,30,30)[i])+t.train(nose,k=K,ku=ku,kz=kz,gap=gap,open_=(0,0,1,1)[i])
    X,Y=p(16,0,31)
    if i==0:
        b+=g(*[ell(X+12*j+j*j*2.4,Y-6-3.4*j,6+j*2.6,4+j*1.4,'#dfe9e6',round(.85-.13*j,2)) for j in range(6)][::-1])
        for dx,dy,l in ((40,38,60),(76,28,70),(112,40,54),(20,64,40),(150,24,60),(64,62,46)): b+=path(f'M{180+dx} {176+dy-dx*.577}l{l*.866} {-l*.5}',stroke=OFF,sw=2.4,op=.75)
        b+=path('M196 82l52 -30M150 122l34 -20',stroke=OFF,sw=2,op=.5)
    if i==1:
        b+=steam(X,Y-2,1.3,.5)
        for u in (14,-8): q=p(u,9,1); b+=''.join(path(f'M{f(q[0])} {f(q[1])}l{a} {c}',stroke=WARM,sw=2) for a,c in ((-13,2),(-10,9),(-3,12)))+glow(q[0],q[1],14,.8)
        for q in (42,86,130): A,B=t.pt(nose-q*K*.82,34,40); b+=path(f'M{f(A-9)} {f(B-30)}l5 -8M{f(A)} {f(B-34)}v-9M{f(A+9)} {f(B-34)}l5 -8',stroke=OFF,sw=2.2,op=.9)
        for q in (0,): A,B=p(30,0,10); b+=path(f'M{f(A-6)} {f(B-20)}Q{f(A-15)} {f(B-6)} {f(A-10)} {f(B+10)}M{f(A-14)} {f(B-16)}Q{f(A-22)} {f(B-5)} {f(A-18)} {f(B+6)}',stroke=OFF,sw=2.2,op=.8)
    if i>=2: b+=steam(X,Y-2,1,.4,4)
    P=[t.pt(nose-q,38,5) for q in ((57*K,99*K) if i==2 else (70*K,112*K))]
    for (A,B),c,hh in zip(P,(LC['f'],LC['s']),('#2b2430','#5a3a2a')):
        if i==2: b+=path(f'M{f(A+2)} {f(B-20)}Q{f(A+14)} {f(B-36)} {f(A+24)} {f(B-2)}',stroke=OFF,sw=2,dash='2 5')+ell(A+15,B+8,5,2,'#071a29',.4)+g(person(0,0,1.25,c,hh,True),x=A+15,y=B-12)+ell(A+32,B+12,5.4,2.2,'#071a29',.3)
        if i==3: b+=person(A+14,B+9,1.25,c,hh,True,'#c2483f')+person(A+34,B-1,1.2,('#7fd0a8',LC['a'])[c==LC['s']],'#3a2a2a')
    for u in (-86,84): X,Y=t.pt(s(168,166)+u,42,5); b+=lampf(X,Y,1.25)
    if i==3: b+=g(*[ell(sx+dx,ft-4+dy,r,r*.8,'#eef4f1',o) for dx,dy,r,o in ((-56,-14,13,.8),(-40,-4,16,.9),(-16,2,14,.9),(10,0,17,.9),(36,-3,15,.9),(56,-14,12,.75),(68,-30,7,.5),(-68,-32,8,.5))])+''.join(path(f'M{a} {c}v-7M{a-3.5} {c-3.5}h7',stroke='#fff0c4',sw=1.8) for a,c in ((18,76),(118,70),(134,96)))
    return b
def motion():
    b=rect(0,0,1280,340,INK); C=(('0.0 วิ','รถไฟพุ่งเข้าหาสถานี'),('0.4 วิ','เบรก ตู้ยุบตัวเข้าหากัน'),('0.9 วิ','ประตูเปิด เพื่อนกระโดดลง ไฟติด'),('1.3 วิ','ป้ายพลิกเป็นชื่อทริป ไอน้ำฟุ้ง'))
    b+=path('M24 280H1256',stroke='#3a5a68',sw=7)+path('M24 280H1256',stroke=LC['f'],sw=4)
    for i,(a,c) in enumerate(C):
        x=24+i*312; b+=g(clip(f'dms{i}',rect(x,20,296,236,'#000',14),g(stage(i),x=x,y=20)),rect(x,20,296,236,'none',14,'#2f5670',1.5),ell(x+12,280,7,None,INK,None,OFF,3.5),T(x,315,a,16,WARM,800),T(x+54,315,c,16,OFF,600),id=f'เฟรม {i+1}')
    return b

SCREENS={'desktop':(1280,800,desktop()),'mobile_home':(390,844,mobile_home()),'mobile_trip':(390,844,mobile_trip()),'motion':(1280,340,motion())}
if __name__=='__main__': preview(SCREENS,'d')
