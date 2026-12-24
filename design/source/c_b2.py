"""Concept B, version 1: the remaining screens. Same toys, tiles and data as c_b.py."""
from c_b import *
from c_b import button as icon_button
W,H=390,844
ST={n:[q]*c for n,(q,c) in VIS.items()}                       # place -> layers, bottom to top
FAM={n:v for n,v in ST.items() if v[0]=='friends'}
WHO=['มิน','ต้น','แพรว','โอ๊ต']
EDGE='#7785c2'; TINT='#e6ecff'; LINK='#1c39ab'
CELLS,AT=layout()
NAMED=dict(AT)
for _n,_of,_d in (('ลำพูน','เชียงใหม่','s'),('ลำปาง','เชียงราย','s'),('พะเยา','เชียงราย','se'),('แพร่','พะเยา','s'),('สุโขทัย','ลำปาง','s'),('อุตรดิตถ์','น่าน','s'),('พิษณุโลก','แพร่','s'),('กำแพงเพชร','สุโขทัย','s'),('ตาก','ลำพูน','s'),('เพชรบูรณ์','อุตรดิตถ์','s'),('พิจิตร','พิษณุโลก','s')):
    NAMED[_n]=nb(*NAMED[_of])[_d]; assert NAMED[_n] in CELLS and list(NAMED.values()).count(NAMED[_n])==1,_n
MORE=[n for n in NAMED if n not in AT]
WHITE=('#e3e8fb','#c3cdef')

def button(x,y,w,h,s,size=16,fill=SEA,lip='#142a86',color='#ffffff',icon=True):
    if icon: return icon_button(x,y,w,h,s,size,fill,lip,color)
    return g(slab(x,y,w,h,12,fill,lip,5),text(x+w/2,y+h/2+size*.36,s,size,color,w=700,anchor='middle'),id='ปุ่ม '+s)

# ---------- board with per-tile states
def where(n): return CELLS[NAMED[n]] if n in NAMED else ISL[n]
def cam(n,X,Y,s,k): lo,la=where(n); return X-(lo-97.4)*s, Y-(20.45-la)*s*k
def stack(X,Y,r,hl,k,qs,sel=False,shade=()):
    """One slab per trip, bottom to top, each in its own group's colour."""
    e=max(1.2,r*.018)
    return ''.join(tile(X,Y-i*hl,r,hl-(e if i<len(qs)-1 else 0),q,k,shade=shade if i==len(qs)-1 else (),sel=sel and i==len(qs)-1)+(poly([(x,y-(i+1)*hl+e) for x,y in hx(X,Y,r,k)],dark(COL[q][4],.4,INK)) if i<len(qs)-1 else '') for i,q in enumerate(qs))
def world(w,h,x0,y0,s,k,h0,hl,vis,sel=None,over={},sunk=(),labels=(),pins={},ps=.55,ls=13,mini=1.12,selk=1.15,toys=True,seaid='ทะเล'):
    """Like c_b.board, plus: vis = layers per place, sunk = places filtered out, over = {name: fn(X,Y,R)} drawn instead of the tile."""
    R=RR*s; pr=lambda p:(x0+(p[0]-97.4)*s,y0+(20.45-p[1])*s*k); inv={v:n for n,v in NAMED.items()}; ring=set()
    for c in CELLS: ring|=set(nb(*c).values())
    d=['','']
    for i in range(int((-x0/s)/(1.5*RR))-4,int(((w-x0)/s)/(1.5*RR))+5):
        for j in range(-40,70):
            X,Y=pr(ll(i,j))
            if -R<X<w+R and -R<Y<h+R and (i,j) not in CELLS: d[(i,j) in ring]+='M'+'L'.join(f'{f(a)} {f(b)}' for a,b in hx(X,Y,R*.94,k))+'Z'
    o=g(path(d[0],'#2a4bcd') if d[0] else '',path(d[1],'#3a60e2') if d[1] else '',id=seaid)
    it=[(p[1],p[0],inv.get(c),c) for c,p in CELLS.items()]+[(p[1],p[0],n,None) for n,p in ISL.items()]; it.sort(key=lambda t:(-t[0],t[1]))
    it=[t for t in it if -R*1.3<pr((t[1],t[0]))[0]<w+R*1.3 and -R*1.5<pr((t[1],t[0]))[1]<h+R*2.4]
    hh=lambda n:(h0*.3 if n in sunk else hl*len(vis[n]) if n in vis else h0)
    o+=path(''.join('M'+'L'.join(f'{f(a)} {f(b)}' for a,b in hx(pr((lo,la))[0]+R*.2,pr((lo,la))[1]+R*.3,R*1.02,k))+'Z' for la,lo,n,c in it),'#18309a')
    pos={}
    for q,(la,lo,n,c) in enumerate(it):
        X,Y=pr((lo,la)); r=R*(.965 if c else .9); z=hh(n); sc=round(R/34*mini,3); sh=[]
        if c:
            for e in ('nw','n'):
                m=inv.get(nb(*c)[e])
                if m in vis and hh(m)>z+2: sh.append(e)
        if n: pos[n]=(X,Y-z)
        if n in over: t=over[n](X,Y,r)
        elif n in sunk:
            u=vis[n][0]; t=tile(X,Y,r,z,k=k,shade=sh,cols=[mix(a,b,.8) for a,b in zip(COL[u],COL['none'])])+g(landmark(n),x=X,y=Y-z,s=sc,op=.22)
        elif n in vis: t=stack(X,Y,r,hl,k,vis[n],n==sel,sh)+g(landmark(n),x=X,y=Y-z,s=sc)
        else:
            t=tile(X,Y,r,z,'none',k,shade=sh)
            if n in labels: t+=text(X,Y-z+5,n,13,INK,w=600,anchor='middle')
            elif toys=='dense': t+=g(*[g(ghost(c[0]*3+c[1]+j*2),x=u,y=v,s=1.15) for j,(u,v) in enumerate(((-11,-6),(12,-5),(1,9)))],x=X,y=Y-z,s=sc)
            elif toys and (c is None or (c[0]*7+c[1]*5)%5<3): t+=g(P(palm,0,2,.7,*WHITE) if c is None else ghost(c[0]*3+c[1]),x=X,y=Y-z,s=sc)
        o+=g(t,id=f'จังหวัด {n}' if n else f'tile {q}')
    for n,(side,dx,dy) in sorted(pins.items(),key=lambda q:pos[q[0]][1]):
        X,Y=pos[n]; o+=pinb(X+dx*R,Y+dy*R,vis[n][-1],ps*(selk if n==sel else 1),n,side,ls)
    return o,pos
def lifted(z,qs,hl,k,label=None,toy=None,h0=5,mini=1.12,ring=True):
    """Tile picked up off the board: hole and shadow stay behind."""
    def fn(X,Y,R):
        o=poly(hx(X,Y,R,k),'#8f9fdc')+poly(hx(X,Y,R*.72,k),'#5f73c4')
        o+=path(''.join(f'M{f(X+a*R)} {f(Y+b*R*k-2)}V{f(Y+b*R*k-z+5)}' for a,b in ((-1,0),(1,0),(-.5,.866),(.5,.866))),stroke='#ffffff',sw=2,dash='1 6')
        n=len(qs) or 1; hh=hl*n if qs else h0
        o+=stack(X,Y-z,R,hl,k,qs,True) if qs else tile(X,Y-z,R,hh,'none',k,sel=True)
        return o+(g(landmark(toy),x=X,y=Y-z-hh,s=round(R/.965/34*mini,3)) if toy else '')
    return fn

# ---------- small UI
def lock(x,y,c=INK,s=1): return g(path('M4 8V5.5A4 4 0 0 1 12 5.5V8',stroke=c,sw=2.2)+rect(1.5,8,13,9.5,c,2.5),x=x,y=y,s=s)
def check(x,y,c=INK,s=1,sw=3): return path(f'M{f(x)} {f(y+5*s)}L{f(x+4*s)} {f(y+9*s)}L{f(x+12*s)} {f(y)}',stroke=c,sw=sw)
def back(x=16,y=56): return g(slab(x,y,44,44,12,d=4),path(f'M{x+26} {y+14}L{x+17} {y+22}L{x+26} {y+30}',stroke=INK,sw=3),id='ย้อนกลับ')
def close(x,y,fill=TINT): return g(rect(x,y,44,44,fill,12),path(f'M{x+15} {y+15}L{x+29} {y+29}M{x+29} {y+15}L{x+15} {y+29}',stroke=INK,sw=3),id='ปิด')
def sheet(y,handle=True): return rect(0,y,W,H-y+30,'#ffffff',20)+(rect(173,y+9,44,5,LIP,2.5) if handle else '')
def field(x,y,w,s,h=44,ph=False,icon=''): return rect(x,y,w,h,'#ffffff',10,EDGE,1.5)+icon+text(x+(42 if icon else 14),y+(27.5 if h<=56 else 26),s,16,MUTE if ph else INK)
def cal(x,y): return rect(x,y+2,18,16,'none',3,LINK,2)+path(f'M{x} {y+8}H{x+18}M{x+5} {y}V{y+4}M{x+13} {y}V{y+4}',stroke=LINK,sw=2)
def lens(x,y): return ell(x+7,y+7,6.5,6.5,'none',stroke=LINK,sw=2.5)+path(f'M{x+12} {y+12}L{x+18} {y+18}',stroke=LINK,sw=2.8)
def face(X,Y,r,i,pre): return avatar(X,Y,r,*AV[i],id=f'{pre}{i}')
def second(x,y,w,h,s,size=16,icon=False): return button(x,y,w,h,s,size,TINT,LIP,LINK,icon)
def dashed(x,y,w,h,r=10): return rect(x,y,w,h,'#f6f8ff',r).replace('/>',f' stroke="{EDGE}" stroke-width="1.8" stroke-dasharray="5 5"/>')
def plus(X,Y,r=7,c=LINK,sw=3): return path(f'M{f(X-r)} {f(Y)}H{f(X+r)}M{f(X)} {f(Y-r)}V{f(Y+r)}',stroke=c,sw=sw)
def step(n): return g(rect(306,62,68,32,INK,8),text(340,84,f'{n} จาก 2',14,'#ffffff',w=600,anchor='middle'),id='ขั้นตอน')
def life(*a): return g(*a,id='ทะเลมีชีวิต')

def ph_field(id,x,y,w,h):
    u=h/80; return photo(id,x,y,w,h,rect(0,0,w,h,'#a9d4ff'),ell(w*.8,h*.24,8*u,8*u,'#fff4c8'),path(f'M0 {f(h*.55)}L{f(w*.24)} {f(h*.24)}L{f(w*.46)} {f(h*.5)}L{f(w*.7)} {f(h*.3)}L{w} {f(h*.56)}V{h}H0Z','#5f9be0'),fogbank(h*.54,w,'#ffffff',7*u,5),*[path(f'M0 {f(h*q)}Q{f(w*.5)} {f(h*(q-.1))} {w} {f(h*(q+.03))}V{h}H0Z',c) for q,c in ((.68,'#56b13e'),(.78,'#74c746'),(.88,'#9bdc55'))],house(w*.68,h*.76,1.1*u),meeple(w*.3,h*.95,19*u,'#ff5c9a'))

def form(x,y,w,pre,gap=0,note=True):
    """Trip fields shared by phone and desktop. Returns (svg, bottom y)."""
    L=lambda s,yy:text(x,yy,s,14,INK,w=600); o=L('ชื่อทริป',y)+field(x,y+9,w,'ปัวหน้าหนาว'); y+=77+gap
    o+=L('วันที่',y)+field(x,y+9,w,'23-25 ม.ค. 2569',icon=cal(x+14,y+21)); y+=77+gap
    o+=L('กลุ่ม',y); cw=(w-16)/3
    for i,q in enumerate(GN):
        a=x+i*(cw+8); on=i==0; b=y+9
        o+=g(rect(a,b,cw,62,COL[q][0] if on else '#ffffff',11,INK if on else EDGE,2.5 if on else 1.5),meeple(a+cw/2-1,b+31,23,'#ffffff' if on else COL[q][0],COL[q][4]),
            text(a+cw/2,b+53,GN[q],14,INK,w=700 if on else 600,anchor='middle'),(ell(a+cw-13,b+13,8.5,8.5,INK)+check(a+cw-17.6,b+9.2,'#ffffff',.75,2.4)) if on else '',lock(a+cw-22,b+7,DEEP['solo'],.8) if q=='solo' else '',id='เลือก '+GN[q])
    y+=95+gap; o+=L('ไปกับใคร',y)
    for i in range(4): o+=g(face(x+21+i*52,y+31,20,i,pre+'who'),ell(x+36+i*52,y+45,7.5,7.5,INK,stroke='#ffffff',sw=1.5)+check(x+32+i*52,y+42,'#ffffff',.62,2),id='ไปด้วย '+WHO[i])
    a=x+4*52; o+=g(dashed(a,y+9,44,44,22),plus(a+22,y+31),id='เพิ่มคน'); y+=77+gap
    o+=L('รูป',y); tw=(w-24)/4; o+=ph_fog(pre+'f1',x,y+9,tw,56)+ph_field(pre+'f2',x+tw+8,y+9,tw,56)+ph_market(pre+'f3',x+2*(tw+8),y+9,tw,56)
    a=x+3*(tw+8); o+=g(dashed(a,y+9,tw,56),plus(a+tw/2,y+37),id='เพิ่มรูป'); y+=89+gap
    o+=L('บันทึก',y)+field(x,y+9,w,'เช้านี้หมอกเต็มทุ่ง ปั่นจักรยานจนมือแข็ง')
    return g(o,id='ฟอร์มทริป'),y+53

# ---------- phone
def login():
    x0,y0=cam('เชียงใหม่',86,168,88,.72)
    m,pos=world(W,520,x0,y0,88,.72,9,18,ST,mini=1.05)
    o=rect(0,0,W,H,SEA)+clip('b2_lo',rect(0,0,W,540,'#000'),m,cloud(330,72,.75),cloud(40,330,.6))
    for n,dx,dy,q in (('ลำปาง',2,12,'friends'),('แพร่',0,12,'family'),('กำแพงเพชร',0,12,'solo')): X,Y=pos[n]; o+=meeple(X+dx,Y+dy,34,COL[q][0],COL[q][4])
    o+=statusbar('#ffffff')+sheet(506,False)
    o+=logo(38,536,17)+text(74,556,'Trip Tracker',30,INK,w=700)+text(20,592,'ทุกทริปที่เคยไป อยู่บนแผนที่เดียวกัน',16,MUTE)
    G=''.join(path(d,c) for d,c in (('M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z','#4285F4'),('M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z','#34A853'),('M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z','#FBBC05'),('M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z','#EA4335')))
    o+=g(rect(20,612,350,50,'#ffffff',12,EDGE,1.5),g(G,x=88,y=626,s=1.2),text(122,643,'เข้าสู่ระบบด้วย Google',17,INK,w=600),id='ปุ่ม Google')
    o+=path('M20 684H170M220 684H370',stroke=LINE,sw=1.5)+text(195,689,'หรือ',14,MUTE,anchor='middle')
    o+=g(field(20,704,350,'อีเมลของคุณ',48,True),id='ช่องอีเมล')+button(20,762,350,48,'ส่งลิงก์เข้าอีเมล',17,icon=False)
    return o+homebar(INK)

def empty():
    pick='เพชรบูรณ์'; hop=lifted(22,[],10,.77,h0=8)
    m,pos=world(W,H,9,176,45,.77,5,10,{},over={pick:hop})
    X,Y=pos[pick]; o=rect(0,0,W,H,SEA)+m
    o+=path(f'M{X-30} {Y-38}Q{X-36} {Y-26} {X-30} {Y-14}M{X+30} {Y-38}Q{X+36} {Y-26} {X+30} {Y-14}',stroke=LINK,sw=2.6)
    o+=poly(hx(X,Y-25,RR*45*.965,.77),'none',COL['solo'][2],3.5)
    mx,my=X-66,Y+16
    o+=meeple(mx,my,50,COL['solo'][0],COL['solo'][4])
    bx,by=X-110,Y-104; o+=g(poly([(mx+2,by+36),(mx+18,by+36),(mx+6,by+50)],INK),rect(bx,by,196,40,INK,10),text(bx+98,by+26,'แตะจังหวัดแรกที่เคยไป',16,'#ffffff',w=600,anchor='middle'),id='คำชวน')
    o+=life(whale(300,556,.85),fish(330,630,.65),fish(34,430,.6,'#ff8fba',-1),longtail(56,500,.75),*[waves(a,b,.75) for a,b in ((30,560),(248,620),(350,480),(40,395))],cloud(330,206,.6))
    o+=statusbar('#ffffff')+text(20,80,'Trip Tracker',22,'#ffffff',w=700)+text(370,79,'0 จาก 77 จังหวัด',14,'#ffffff',w=600,anchor='end')
    o+=g(slab(12,96,140,44,12,COL['solo'][0],COL['solo'][4],4),meeple(31,129,21,'#ffffff',COL['solo'][4]),text(45,123,'ส่วนตัว',14,INK,w=600),lock(96,109,INK,.9),text(141,123,'0',14,INK,w=700,anchor='end'),id='กลุ่ม ส่วนตัว')
    o+=g(rect(160,96,134,46,INK,12),plus(180,119,6,'#ffffff',2.8),text(195,124,'สร้างกลุ่ม',14,'#ffffff',w=600),id='สร้างกลุ่ม')
    o+=sheet(692)+text(20,734,'แผนที่นี้รอสีจากคุณ',20,INK,w=700)+text(20,758,'หนึ่งทริปคือหนึ่งชั้น ไปซ้ำตัวต่อก็สูงขึ้น',15,MUTE)+button(16,772,358,46,'เพิ่มทริปแรก',17)
    return o+homebar(INK)

def add_place():
    k=.74; s=76; x0,y0=cam('น่าน',238,330,s,k); names=MORE
    m,pos=world(W,700,x0,y0,s,k,8,15,ST,over={'น่าน':lifted(34,['solo'],16,k,toy='น่าน',mini=1.05)},labels=names,mini=1.05)
    X,Y=pos['น่าน']; o=rect(0,0,W,H,SEA)+m
    o+=pinb(X+20,Y-32,'solo',.8,'น่าน','r',16)
    o+=cloud(352,196,.6)+statusbar('#ffffff')+back()+text(76,85,'ไปจังหวัดไหนมา',20,'#ffffff',w=700)+step(1)
    o+=g(slab(16,112,358,50,12),lens(32,128),text(64,143,'ค้นหาจังหวัด',16,MUTE),id='ค้นหา')
    o+=g(slab(326,552,48,96,12),rect(326,552,48,96,'none',12,EDGE,1.5),path('M338 600H362',stroke=LINE,sw=1.5),plus(350,576,7,INK,2.8),path('M343 624H357',stroke=INK,sw=2.8),id='ซูม')
    o+=sheet(680)+minitile(44,726,22,'solo',14)+text(80,726,'น่าน',22,INK,w=700)+text(80,749,'เคยไปแล้ว 1 ทริป ทริปนี้จะเป็นชั้นที่ 2',15,MUTE)+button(16,768,358,48,'ใช้จังหวัดนี้',17,icon=False)
    return o+homebar(INK)

def rising(X,Y,R,k,hl,gap,mini=1.0):
    """The new pink layer coming down on น่าน's existing green one."""
    r=R; o=stack(X,Y,r,hl,k,['solo'])+poly([(x,y-hl) for x,y in hx(X,Y,r*.8,k)],COL['solo'][3])
    o+=path(''.join(f'M{f(X+a*r)} {f(Y-hl+b*r*k-2)}V{f(Y-hl+b*r*k-gap+3)}' for a,b in ((-1,0),(1,0),(-.5,.866),(.5,.866))),stroke=INK,sw=2.2,dash='1 6')
    return o+tile(X,Y-hl-gap,r,hl,'friends',k,sel=True)+g(landmark('น่าน'),x=X,y=Y-2*hl-gap,s=round(r/34*mini,3))
def add_detail():
    k=.62; s=138; x0,y0=cam('น่าน',195,174,s,k)
    m,pos=world(W,262,x0,y0,s,k,10,20,ST,over={'น่าน':lambda X,Y,R:rising(X,Y,R,k,18,20,.92)},mini=.85)
    o=rect(0,0,W,H,SEA)+clip('b2_ad',rect(0,0,W,262,'#000'),m)+statusbar('#ffffff')+back()+step(2)
    y=230; o+=sheet(y,False); F,b=form(20,y+28,350,'b2_ad_'); o+=F
    o+=rect(0,758,W,86,'#ffffff')+path('M0 758H390',stroke=LINE,sw=1.5)+button(16,768,358,48,'วางหมุด',17,icon=False)
    o+=g(rect(20,184,72,30,INK,8,'#ffffff',1.5),text(56,205,'น่าน',17,'#ffffff',w=700,anchor='middle'),id='ป้ายจังหวัด')
    return o+homebar(INK)

CM=[('หนาวแรกบนดอย','12-15 ธ.ค. 2568',(0,1,2,3)),('กินรอบนิมมาน','8-10 ก.พ. 2567',(0,2,3)),('ไปหาช้างแม่แตง','21-23 ต.ค. 2566',(0,1))]
def province():
    k=.6; r=78; X=94; hl=26; tops=(232,384,536); base=700
    x0,y0=cam('เชียงใหม่',X,base,r/.965/RR,k)
    m,_=world(W,H,x0,y0,r/.965/RR,k,10,20,{n:v for n,v in ST.items() if n!='เชียงราย'},over={'เชียงใหม่':lambda X,Y,R:poly(hx(X,Y,R,k),'#8f9fdc')+poly(hx(X,Y+4,R*.86,k),'#6d80cf')},mini=.9)
    o=rect(0,0,W,H,SEA)+m
    for a,b in ((-1,0),(1,0),(-.5,.866),(.5,.866)): o+=path(f'M{f(X+a*r)} {f(tops[0]+b*r*k+hl)}V{f(base+b*r*k)}',stroke='#ffffff',sw=2,dash='1 7')
    toys=(g(landmark('เชียงใหม่'),s=2.05),stall(-24,8,1.15,'#ffb01f')+stall(26,2,1.15,'#22b48c')+meeple(4,28,24,'#ffffff','#a9b5e2'),P(tree,-38,-6,1.2,'#38b069')+P(tree,40,-10,1,'#2f9f5c')+elephant(4,16,1.35))
    for i in (2,1,0):
        y=tops[i]; name,date,who=CM[i]
        o+=g(tile(X,y+hl,r,hl,'friends',k,sel=i==0),g(toys[i],x=X,y=y),id=f'ชั้นที่ {3-i}')
        cy=y-32; o+=path(f'M{X+r-8} {y+8}H196',stroke=INK,sw=2.5)+ell(X+r-8,y+8,5.5,5.5,INK,stroke='#ffffff',sw=2)
        o+=g(slab(188,cy,186,104,12),text(202,cy+28,name,17,INK,w=700),text(202,cy+50,date,14,MUTE),*[face(215+j*22,cy+78,12,q,f'b2_pv{i}_') for j,q in enumerate(who)],path(f'M{352} {cy+71}L{359} {cy+78}L{352} {cy+85}',stroke=LINK,sw=3),id='ทริป '+name)
    o+=statusbar('#ffffff')+back()+text(76,86,'เชียงใหม่',26,'#ffffff',w=700)+text(370,85,'3 ทริป',16,'#ffffff',w=600,anchor='end')
    o+=g(rect(0,752,W,92,'#ffffff'),button(16,764,358,50,'เพิ่มทริปที่เชียงใหม่',17),id='แถบล่าง')
    return o+homebar(INK)

def chips(on,y=96):
    x=12; o=''
    for q,w in (('friends',122),('family',122),('solo',110)):
        a=q in on; c=INK if a else '#ffffff'
        o+=g(slab(x,y,w,44,12,COL[q][0],COL[q][4],4) if a else rect(x+1,y+3,w-2,42,'#1a349f',12,'#a9b8f5',1.5),
            (rect(x+9,y+13,20,20,INK,5)+check(x+13,y+18.5,'#ffffff',1,2.8)) if a else rect(x+10,y+14,18,18,'none',5,'#ffffff',2),
            text(x+34,y+(27 if a else 29),GN[q],14,c,w=700 if a else 400),text(x+w-10,y+(27 if a else 29),str(GC[q]),14,c,w=700 if a else 400,anchor='end'),id=f'ตัวกรอง {GN[q]} '+('เปิด' if a else 'ปิด')); x+=w+6
    return o
def filter_():
    off=[n for n in ST if ST[n][0]!='family']
    pins={'กรุงเทพ':('b',.45,.38),'อยุธยา':('l',-.55,0),'เขาใหญ่':('r',.6,0),'ขอนแก่น':('r',.6,0),'กระบี่':('r',.6,0)}
    m,pos=world(W,H,9,184,45,.77,7,13,ST,sunk=off,pins=pins)
    o=rect(0,0,W,H,SEA)+m+life(whale(300,560,.85),fish(330,640,.65),fish(30,404,.6,'#ff8fba',-1),longtail(50,486,.8),meeple(46,482,14,'#ffc52e'),meeple(56,483,14,'#ffc52e'),g(boat(0,0,0,.6,'#ff7a45'),x=214,y=590),*[waves(a,b,.75) for a,b in ((30,540),(248,630),(350,494))],cloud(330,196,.6))
    o+=statusbar('#ffffff')+text(20,80,'Trip Tracker',22,'#ffffff',w=700)+text(370,79,'5 จาก 77 จังหวัด',14,'#ffffff',w=600,anchor='end')+chips(['family'])
    y=692; o+=sheet(y)+meeple(38,y+60,34,COL['family'][0],COL['family'][4])+text(68,y+42,'ครอบครัว 6 ทริป',17,INK,w=700)+text(68,y+62,'ซ่อนอีก 2 กลุ่มไว้อยู่',14,MUTE)
    o+=g(rect(252,y+22,122,44,TINT,10),text(313,y+50,'แสดงทุกกลุ่ม',15,LINK,w=700,anchor='middle'),id='แสดงทุกกลุ่ม')+button(16,y+78,358,48,'เพิ่มทริป',17)
    return o+homebar(INK)

def group():
    m,pos=world(W,384,150,62,27,.74,3,8,FAM,mini=1.35,toys=False)
    o=rect(0,0,W,H,SEA)+clip('b2_gr',rect(0,0,W,400,'#000'),m)+statusbar('#ffffff')+back()
    o+=text(20,148,'แก๊งเพื่อน',30,'#ffffff',w=700)+text(20,176,'8 ทริป ใน 5 จังหวัด',16,'#ffffff')
    o+=g(longtail(80,312,2.1),*[meeple(47+i*23,303,28+(i%2)*4,COL['friends'][i%2],COL['friends'][4]) for i in range(4)],waves(26,346),waves(130,352),id='เรือของกลุ่ม')
    y=378; o+=sheet(y,False)+text(20,y+36,'สมาชิก 4 คน',18,INK,w=700)
    for i,n in enumerate(WHO):
        a=y+50+i*56; o+=g(path(f'M72 {a}H370',stroke=LINE,sw=1.5) if i else '',face(42,a+28,20,i,'b2_gr_'),text(76,a+34,n+(' (คุณ)' if i==0 else ''),17,INK,w=600),(rect(298,a+14,72,28,light(COL['friends'][0],.8),7)+text(334,a+33,'เจ้าของ',14,DEEP['friends'],w=700,anchor='middle')) if i==0 else '',id='สมาชิก '+n)
    a=y+50+4*56; o+=rect(0,a+6,W,8,'#eef2ff')+text(20,a+44,'ชวนเพื่อน',18,INK,w=700)+text(20,a+68,'คนที่มีลิงก์นี้เข้ากลุ่มและเพิ่มทริปได้',15,MUTE)
    o+=second(16,a+84,175,50,'คัดลอกลิงก์',16)+button(199,a+84,175,50,'แชร์ลิงก์',16,icon=False)
    return o+homebar(INK)

def invite():
    m,pos=world(W,560,30,76,42,.72,5,12,FAM,mini=1.2)
    o=rect(0,0,W,H,SEA)+clip('b2_in',rect(0,0,W,580,'#000'),m,cloud(338,96,.7))
    bx,by=286,432; o+=g(longtail(bx,by,2.7),*[meeple(bx-54+i*24,by-12,31+(i%2)*4,COL['friends'][i%2],COL['friends'][4]) for i in range(4)],path(scale_path(MP,33,bx+55,by-13),'none','#ffffff',2.4,'4 5'),waves(bx-60,by+34),waves(bx+56,by+36),id='เรือที่เว้นที่ให้คุณ')
    y=548; o+=statusbar('#ffffff')+sheet(y,False)
    o+=''.join(face(44+i*46,y+46,22,i,'b2_in_') for i in range(4))+text(370,y+52,'สมาชิก 4 คน',15,MUTE,anchor='end')
    o+=text(20,y+110,'มินชวนคุณเข้าแก๊งเพื่อน',26,INK,w=700)+text(20,y+140,'เห็นทริปทั้งหมดของกลุ่ม และเพิ่มทริปของคุณได้',16,MUTE)
    o+=button(16,y+164,358,50,'เข้าร่วมกลุ่ม',18,icon=False)+g(text(195,y+254,'ไว้ทีหลัง',16,LINK,w=600,anchor='middle'),rect(120,y+226,150,44,'#ffffff',10,op=0),id='ไว้ทีหลัง')
    return o+homebar(INK)

# ---------- desktop
def doi(X,y,sc):
    """Close-up of the เชียงใหม่ tile top, drawn for a tile of radius 138."""
    t=g(mountain(0,0,0,42,88,'#2fa37c'),x=-52,y=-16)+g(mountain(0,0,0,26,50,'#45b98c',None),x=2,y=-26)+P(chedi,-56,3,1.12)
    for a,b,s in ((-108,0,.95),(-94,14,1.15),(-14,-14,.8)): t+=P(pine,a,b,s,'#1f8f6c')
    t+=g(terraces(0,0,1.75),x=62,y=-14)+tentp(50,-46,.62,'#ffc52e')+tentp(82,-24,.6,'#ff7a45')+P(pine,34,-26,.6,'#1c7f55')+cloud(104,-10,.6)+cloud(22,-8,.5)
    t+=path('M-36 17C-16 26 10 -6 52 6S60 44 8 46',stroke='#ffffff',sw=5,dash='1 10')+stall(-32,46,1.05,'#ffb01f')+stall(14,54,1.05,'#ff7a45')+stall(60,44,1.05,'#22b48c')
    t+=''.join(meeple(a,b,h,c,d) for a,b,h,c,d in ((-76,34,25,'#ffffff','#a9b5e2'),(-60,42,25,'#ffc52e','#b96f06'),(84,30,24,'#6ce6c3','#087a6b'),(-9,72,25,'#3a62f0','#1c39ab')))
    return g(ell(4,6,104,48,COL['friends'][3],.28)+t+P(pine,112,18,.85,'#1f8f6c')+num(-92,-36,1)+num(102,-52,2)+num(14,4,3),x=X,y=y,s=sc,id='เชียงใหม่ระยะใกล้')
def desk_trip():
    k=.66; s=450; x0,y0=cam('เชียงใหม่',396,560,s,k)
    m,pos=world(840,800,x0,y0,s,k,28,36,ST,over={'เชียงใหม่':lambda X,Y,R:stack(X,Y,R,36,k,ST['เชียงใหม่'],True)+doi(X,Y-108,R/138)},mini=.6,toys='dense')
    o=rect(0,0,1280,800,SEA)+clip('b2_dt',rect(0,0,840,800,'#000'),m)
    o+=g(slab(24,24,176,48,12),path('M46 40L38 48L46 56',stroke=INK,sw=3),text(60,54,'แผนที่ทั้งหมด',16,INK,w=600),id='กลับแผนที่')
    o+=g(slab(24,674,48,96,12),rect(24,674,48,96,'none',12,EDGE,1.5),path('M36 722H60',stroke=LINE,sw=1.5),plus(48,698,7,INK,2.8),path('M41 746H55',stroke=INK,sw=2.8),id='ซูม')
    px,pw=800,480; o+=rect(px-6,0,pw+6,800,LIP)+rect(px,0,pw,800,'#ffffff'); x=px+28; w=pw-56
    o+=text(x,58,'หนาวแรกบนดอย',32,INK,w=700)+text(x,88,'เชียงใหม่ · 12-15 ธ.ค. 2568',16,MUTE)+close(px+pw-68,24)
    o+=g(rect(x,106,120,34,light(COL['friends'][0],.8),8),meeple(x+18,133,20,COL['friends'][0],COL['friends'][4]),text(x+36,129,'แก๊งเพื่อน',15,INK,w=600),id='กลุ่ม')
    o+=ph_fog('b2_dt_f',x,158,w,196)+''.join(fn(i,x+j*(w+10)/3,364,(w-20)/3,92) for j,(fn,i) in enumerate(((ph_temple,'b2_dt_t'),(ph_market,'b2_dt_m'),(ph_fog,'b2_dt_g'))))
    o+=text(x,492,'ตื่นตีห้าไปดูทะเลหมอก หนาวจนมือชา แต่คุ้มมาก',17,INK)
    o+=text(x,532,'จุดที่แวะ',16,INK,w=700)+path(f'M{x+22} 562H{x+2*150+22}',stroke='#c5cff3',sw=4,dash='1 10')
    for i,n in enumerate(('ดอยสุเทพ','ม่อนแจ่ม','ถนนคนเดิน')): X=x+22+i*150; o+=g(tile(X,572,20,12,'friends',.66),text(X,565,str(i+1),15,INK,w=700,anchor='middle'),text(x+i*150,606,n,15,INK,w=600),id='จุดแวะ '+n)
    o+=text(x,646,'ไปด้วยกัน',16,INK,w=700)
    for i,n in enumerate(WHO): X=x+i*106; o+=g(face(X+18,678,18,i,'b2_dt_'),text(X+44,684,n,15,INK),id='คน '+n)
    o+=path(f'M{px} 716H1280',stroke=LINE,sw=1.5)+second(x,730,w/2-6,48,'แก้ไขทริป',16)+button(x+w/2+6,730,w/2-6,48,'เพิ่มรูป',16)
    return o
def desk_add():
    k=.66; x0,y0=640,66
    m,pos=world(1280,800,x0,y0,77,k,8,16,ST,over={'น่าน':lambda X,Y,R:rising(X,Y,R,k,16,34)},pins={},mini=1)
    X,Y=pos['น่าน']; top=Y-16-34
    o=rect(0,0,1280,800,SEA)+m+life(whale(1140,600,1.1),longtail(520,672,1.25),meeple(514,666,20,'#ff5c9a'),meeple(528,667,20,'#ffc52e'),fish(590,612,.8),fish(1080,706,.75,'#6ce6c3',-1),g(boat(0,0,0,.85,'#ff7a45'),x=940,y=668),*[waves(a,b) for a,b in ((470,470),(590,540),(470,740),(1240,520),(1100,770),(1020,640))],cloud(1130,120,1),cloud(480,130,.9),cloud(556,300,.6))
    o+=path(f'M{X+52} {top+30}V{top+4}M{X+62} {top+38}V{top+20}',stroke='#ffffff',sw=3)
    o+=pinb(X+22,top+4,'friends',.95,'น่าน','r',16)
    px,pw=24,372; o+=slab(px,20,pw,756,16)+text(px+20,62,'เพิ่มทริป',24,INK,w=700)+close(px+pw-60,34); x=px+20; w=pw-40
    o+=g(rect(x,88,w,52,TINT,10),minitile(x+26,111,15,'friends',10),text(x+52,111,'น่าน',16,INK,w=700),text(x+52,130,'ชั้นที่ 2 ของจังหวัดนี้',13,MUTE),text(x+w-14,120,'เปลี่ยน',15,LINK,w=700,anchor='end'),id='จังหวัดที่เลือก')
    F,b=form(x,168,w,'b2_da_',4); o+=F+button(x,712,w,48,'วางหมุด',17,icon=False)
    return o

SCREENS={n:(w,h,fn()) for n,w,h,fn in (('login',W,H,login),('empty',W,H,empty),('add_place',W,H,add_place),('add_detail',W,H,add_detail),('province',W,H,province),('filter',W,H,filter_),('group',W,H,group),('invite',W,H,invite),('desk_trip',1280,800,desk_trip),('desk_add',1280,800,desk_add))}
if __name__=='__main__':
    import re
    for n,(w,h,b) in SCREENS.items(): ids=re.findall(r' id="([^"]+)"',b); assert len(ids)==len(set(ids)),(n,[i for i in set(ids) if ids.count(i)>1])
    preview(SCREENS,'b2')
