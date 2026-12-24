"""Shared 2.5D + UI drawing helpers. Every function returns an SVG string. No external deps."""
import math, subprocess, json, os
from xml.sax.saxutils import escape
CLI='/Applications/FigCraft.app/Contents/MacOS/figcraft-cli'
HERE=os.path.dirname(os.path.abspath(__file__))

# ---------- colour
def _rgb(c): c=c.lstrip('#'); c=c if len(c)==6 else ''.join(x*2 for x in c); return [int(c[i:i+2],16) for i in (0,2,4)]
def mix(a,b,t):
    A,B=_rgb(a),_rgb(b); return '#%02x%02x%02x'%tuple(round(x+(y-x)*t) for x,y in zip(A,B))
def dark(c,t=.2,to='#1a1440'): return mix(c,to,t)
def light(c,t=.2): return mix(c,'#ffffff',t)

# ---------- basics
def f(n): return ('%.2f'%n).rstrip('0').rstrip('.')
def g(*items,x=0,y=0,s=1,rot=0,id=None,op=None,extra=''):
    t=[]
    if x or y: t.append(f'translate({f(x)} {f(y)})')
    if s!=1: t.append(f'scale({s})')
    if rot: t.append(f'rotate({f(rot)})')
    a=(f' transform="{" ".join(t)}"' if t else '')+(f' id="{escape(id)}"' if id else '')+(f' opacity="{op}"' if op is not None else '')
    return f'<g{a} {extra}>'+''.join(items)+'</g>'
def poly(pts,fill,stroke=None,sw=1,op=None):
    return '<path d="M'+'L'.join(f'{f(x)} {f(y)}' for x,y in pts)+f'Z" fill="{fill}"'+(f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"' if stroke else '')+(f' opacity="{op}"' if op is not None else '')+'/>'
def path(d,fill='none',stroke=None,sw=2,dash=None,op=None,cap='round'):
    return f'<path d="{d}" fill="{fill}"'+(f' stroke="{stroke}" stroke-width="{sw}" stroke-linecap="{cap}" stroke-linejoin="round"' if stroke else '')+(f' stroke-dasharray="{dash}"' if dash else '')+(f' opacity="{op}"' if op is not None else '')+'/>'
def ell(cx,cy,rx,ry=None,fill='#000',op=None,stroke=None,sw=1):
    return f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry if ry is not None else rx)}" fill="{fill}"'+(f' stroke="{stroke}" stroke-width="{sw}"' if stroke else '')+(f' opacity="{op}"' if op is not None else '')+'/>'
def rect(x,y,w,h,fill,r=0,stroke=None,sw=1,op=None):
    return f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{r}" fill="{fill}"'+(f' stroke="{stroke}" stroke-width="{sw}"' if stroke else '')+(f' opacity="{op}"' if op is not None else '')+'/>'
def text(x,y,s,size=16,fill='#000',font='IBM Plex Sans Thai',w=400,anchor='start',op=None):
    """One line only; y is the baseline. Thai is ~0.52*size per spacing glyph wide."""
    return f'<text x="{f(x)}" y="{f(y)}" font-family="{font}" font-size="{size}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}"'+(f' opacity="{op}"' if op is not None else '')+f'>{escape(s)}</text>'
def lines(x,y,ss,size=16,lh=1.6,**k): return ''.join(text(x,y+i*size*lh,s,size,**k) for i,s in enumerate(ss))
def lgrad(id,stops,x1=0,y1=0,x2=0,y2=1):
    return f'<defs><linearGradient id="{id}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">'+''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o,c in stops)+'</linearGradient></defs>'
def clip(id,shape,*items):
    """Clip items to a shape string such as rect(...)."""
    return f'<defs><clipPath id="{id}">{shape}</clipPath></defs><g clip-path="url(#{id})">'+''.join(items)+'</g>'

# ---------- isometric (ground units; +x goes down-right, +y goes down-left, +z goes up). Draw back-to-front: sort by x+y.
C30,S30=math.cos(math.pi/6),.5
def iso(x,y,z=0): return ((x-y)*C30,(x+y)*S30-z)
def prism(pts,z0,h,top,left=None,right=None,stroke=None):
    """Extrude a convex-ish ground polygon [(x,y)..]. Sides shaded by facing."""
    left=left or dark(top,.18); right=right or dark(top,.36); out=[]
    n=len(pts); A=sum(pts[i][0]*pts[(i+1)%n][1]-pts[(i+1)%n][0]*pts[i][1] for i in range(n)); P=pts if A>0 else pts[::-1]
    for i in range(n):
        a,b=P[i],P[(i+1)%n]; nx,ny=b[1]-a[1],-(b[0]-a[0])
        if nx+ny>1e-6:
            t=max(0,min(1,.5+.5*(nx-ny)/(math.hypot(nx,ny)*1.4142)))
            out.append(poly([iso(*a,z0),iso(*b,z0),iso(*b,z0+h),iso(*a,z0+h)],mix(left,right,t)))
    out.append(poly([iso(*p,z0+h) for p in P],top,stroke)); return ''.join(out)
def box(x,y,z,w,d,h,top,left=None,right=None): return prism([(x,y),(x+w,y),(x+w,y+d),(x,y+d)],z,h,top,left,right)
def hexpts(cx,cy,r): return [(cx+r*math.cos(math.pi/3*i),cy+r*math.sin(math.pi/3*i)) for i in range(6)]
def hexa(cx,cy,z,r,h,top,left=None,right=None): return prism(hexpts(cx,cy,r),z,h,top,left,right)
def cyl(cx,cy,z,r,h,top,side=None):
    side=side or dark(top,.2); X,Y=iso(cx,cy,z); rx,ry=r*1.2247,r*.7071
    d=f'M{f(X-rx)} {f(Y-h)}V{f(Y)}A{f(rx)} {f(ry)} 0 0 0 {f(X+rx)} {f(Y)}V{f(Y-h)}Z'
    d2=f'M{f(X+rx*.25)} {f(Y-h)}V{f(Y+ry*.968)}A{f(rx)} {f(ry)} 0 0 0 {f(X+rx)} {f(Y)}V{f(Y-h)}Z'
    return path(d,side)+path(d2,dark(side,.14))+ell(X,Y-h,rx,ry,top)
def cone(cx,cy,z,r,h,c):
    X,Y=iso(cx,cy,z); rx,ry=r*1.2247,r*.7071
    return path(f'M{f(X-rx)} {f(Y)}A{f(rx)} {f(ry)} 0 0 0 {f(X+rx)} {f(Y)}L{f(X)} {f(Y-h)}Z',c)+path(f'M{f(X+rx*.2)} {f(Y+ry*.98)}A{f(rx)} {f(ry)} 0 0 0 {f(X+rx)} {f(Y)}L{f(X)} {f(Y-h)}Z',dark(c,.18))
def ball(cx,cy,z,r,c):
    X,Y=iso(cx,cy,z); return ell(X,Y,r,r,c)+path(f'M{f(X+r*.5)} {f(Y-r*.866)}A{f(r)} {f(r)} 0 0 1 {f(X-r*.7)} {f(Y+r*.714)}A{f(r*1.25)} {f(r*1.25)} 0 0 0 {f(X+r*.5)} {f(Y-r*.866)}Z',dark(c,.16))+ell(X-r*.32,Y-r*.38,r*.2,r*.13,light(c,.45))
def shadow(cx,cy,r,op=.18,c='#12183a'): X,Y=iso(cx,cy,0); return ell(X,Y,r*1.2247,r*.7071,c,op)
def gable(x,y,z,w,d,h,roof,wall='#fff',rh=None,over=2):
    """House: walls + ridged roof (ridge runs along x)."""
    rh=rh or d*.6; o=over; m=y+d/2; t=z+h
    return box(x,y,z,w,d,h,wall)+poly([iso(x+w,y,t),iso(x+w,y+d,t),iso(x+w,m,t+rh)],dark(wall,.36))+\
      poly([iso(x-o,y-o,t-1),iso(x+w+o,y-o,t-1),iso(x+w+o,m,t+rh),iso(x-o,m,t+rh)],dark(roof,.3))+\
      poly([iso(x-o,y+d+o,t-1),iso(x+w+o,y+d+o,t-1),iso(x+w+o,m,t+rh),iso(x-o,m,t+rh)],roof)

# ---------- small props, each stands at ground (x,y) with base z
def tree(x,y,z=0,s=1,c='#4fae6a',trunk='#8a5a3c'): return cyl(x,y,z,1.6*s,9*s,trunk)+ball(x,y,z+17*s,10*s,c)
def pine(x,y,z=0,s=1,c='#2f8f6b',trunk='#7a4e35'): return cyl(x,y,z,1.6*s,6*s,trunk)+cone(x,y,z+5*s,8*s,17*s,c)+cone(x,y,z+14*s,6*s,15*s,light(c,.1))
def palm(x,y,z=0,s=1,c='#3fa66b',trunk='#a8754a'):
    X,Y=iso(x,y,z); tx,ty=X+6*s,Y-30*s; o=path(f'M{f(X)} {f(Y)}Q{f(X-2*s)} {f(Y-18*s)} {f(tx)} {f(ty)}',stroke=trunk,sw=3.2*s)
    for a,k in ((-165,.9),(-125,1),(-60,1),(-15,.95),(20,.75),(160,.75)):
        r=math.radians(a); ex,ey=tx+17*s*math.cos(r),ty+13*s*math.sin(r)+5*s
        o+=path(f'M{f(tx)} {f(ty)}Q{f(tx+10*s*math.cos(r))} {f(ty+12*s*math.sin(r)-7*s)} {f(ex)} {f(ey)}Q{f(tx+7*s*math.cos(r))} {f(ty+7*s*math.sin(r)+1*s)} {f(tx)} {f(ty)}Z',c if a<-40 else dark(c,.15))
    return o
def mountain(x,y,z=0,r=26,h=48,c='#6fa38a',snow='#ffffff'):
    X,Y=iso(x,y,z); rx,ry=r*1.2247,r*.7071
    o=path(f'M{f(X-rx)} {f(Y)}Q{f(X)} {f(Y+ry*1.6)} {f(X+rx)} {f(Y)}L{f(X+rx*.16)} {f(Y-h)}Q{f(X)} {f(Y-h-4)} {f(X-rx*.16)} {f(Y-h)}Z',c)
    o+=path(f'M{f(X+rx*.1)} {f(Y+ry*.78)}Q{f(X+rx*.6)} {f(Y+ry*.6)} {f(X+rx)} {f(Y)}L{f(X+rx*.16)} {f(Y-h)}Q{f(X+rx*.05)} {f(Y-h-2)} {f(X)} {f(Y-h-2)}Z',dark(c,.2))
    if snow: o+=path(f'M{f(X-rx*.16)} {f(Y-h)}Q{f(X)} {f(Y-h-4)} {f(X+rx*.16)} {f(Y-h)}L{f(X+rx*.42)} {f(Y-h*.7)}L{f(X+rx*.18)} {f(Y-h*.76)}L{f(X)} {f(Y-h*.64)}L{f(X-rx*.18)} {f(Y-h*.76)}L{f(X-rx*.42)} {f(Y-h*.7)}Z',snow)
    return o
def chedi(x,y,z=0,s=1,c='#f4c04e',base='#ffffff'):
    X,Y=iso(x,y,z+15*s); o=box(x-13*s,y-13*s,z,26*s,26*s,5*s,base)+box(x-10*s,y-10*s,z+5*s,20*s,20*s,5*s,base)+cyl(x,y,z+10*s,8.5*s,5*s,c)
    def bell(k,cc): return path(f'M{f(X-9*s*k[0])} {f(Y)}C{f(X-9*s*k[0])} {f(Y-14*s)} {f(X-2.5*s*k[0])} {f(Y-14*s)} {f(X-2*s*k[0])} {f(Y-22*s)}L{f(X)} {f(Y-46*s)}L{f(X+2*s)} {f(Y-22*s)}C{f(X+2.5*s)} {f(Y-14*s)} {f(X+9*s)} {f(Y-14*s)} {f(X+9*s)} {f(Y)}Q{f(X)} {f(Y+5*s)} {f(X-9*s*k[0])} {f(Y)}Z',cc)
    return o+bell((1,),c)+path(f'M{f(X+1*s)} {f(Y+2.4*s)}Q{f(X+6*s)} {f(Y+2*s)} {f(X+9*s)} {f(Y)}C{f(X+9*s)} {f(Y-14*s)} {f(X+2.5*s)} {f(Y-14*s)} {f(X+2*s)} {f(Y-22*s)}L{f(X)} {f(Y-46*s)}Z',dark(c,.18))
def tent(x,y,z=0,s=1,c='#ff7a5c'):
    a,b,cn,d=(x-11*s,y+9*s),(x+11*s,y+9*s),(x+11*s,y-9*s),(x-11*s,y-9*s); r1,r2=(x-11*s,y),(x+11*s,y); h=17*s
    return poly([iso(*d,z),iso(*cn,z),iso(*r2,z+h),iso(*r1,z+h)],dark(c,.3))+poly([iso(*b,z),iso(*cn,z),iso(*r2,z+h)],dark(c,.42))+poly([iso(x+11*s,y+3*s,z),iso(x+11*s,y-3*s,z),iso(*r2,z+h)],'#2b2140')+poly([iso(*a,z),iso(*b,z),iso(*r2,z+h),iso(*r1,z+h)],c)
def lighthouse(x,y,z=0,s=1,c='#ff5a4e'):
    o=''.join(cyl(x,y,z+i*9*s,(7-i*.7)*s,9*s,'#ffffff' if i%2 else c) for i in range(4))
    return o+cyl(x,y,z+36*s,6*s,2*s,'#2b2140')+cyl(x,y,z+38*s,3.6*s,7*s,'#ffe58a')+cone(x,y,z+45*s,5.5*s,8*s,c)
def boat(x,y,z=0,s=1,c='#d9643a',sail='#ffffff'):
    X,Y=iso(x,y,z); return path(f'M{f(X-17*s)} {f(Y-7*s)}Q{f(X)} {f(Y+1*s)} {f(X+17*s)} {f(Y-7*s)}Q{f(X+11*s)} {f(Y+7*s)} {f(X)} {f(Y+7*s)}Q{f(X-11*s)} {f(Y+7*s)} {f(X-17*s)} {f(Y-7*s)}Z',c)+path(f'M{f(X)} {f(Y-3*s)}V{f(Y-34*s)}',stroke='#6b4632',sw=1.8*s)+path(f'M{f(X+2*s)} {f(Y-32*s)}Q{f(X+17*s)} {f(Y-18*s)} {f(X+13*s)} {f(Y-6*s)}H{f(X+2*s)}Z',sail)+path(f'M{f(X-2*s)} {f(Y-27*s)}Q{f(X-10*s)} {f(Y-15*s)} {f(X-10*s)} {f(Y-7*s)}H{f(X-2*s)}Z',dark(sail,.12))
def building(x,y,z=0,w=18,d=18,h=50,c='#8fb4ff',win='#ffffff'):
    o=box(x,y,z,w,d,h,c)
    for k in range(int(h//11)):
        zz=z+6+k*11
        for j in range(2):
            a=x+w*(.16+.42*j); o+=poly([iso(a,y+d,zz),iso(a+w*.26,y+d,zz),iso(a+w*.26,y+d,zz+5),iso(a,y+d,zz+5)],win,op=.8)
            a=y+d*(.16+.42*j); o+=poly([iso(x+w,a,zz),iso(x+w,a+d*.26,zz),iso(x+w,a+d*.26,zz+5),iso(x+w,a,zz+5)],win,op=.5)
    return o
def cloud(X,Y,s=1,c='#ffffff',op=.95):
    return g(ell(-20,3,16,11,c),ell(20,4,17,11,c),ell(-4,-6,18,16,c),ell(12,-3,14,13,c),rect(-32,2,66,12,c,6),x=X,y=Y,s=s,op=op)

# ---------- pins, avatars, UI (screen space)
def pin(X,Y,c='#ff5a4e',s=1,label=None,fill='#ffffff',lc='#1a1a2e',font='IBM Plex Sans Thai',ls=13):
    """Map pin whose tip is at X,Y. Optional label pill above."""
    o=ell(0,0,9,4,'#12183a',.25)+path('M0 0C-4 -12 -17 -19 -17 -32A17 17 0 1 1 17 -32C17 -19 4 -12 0 0Z',c)+path('M3 -48.7A17 17 0 0 1 17 -32C17 -19 4 -12 0 0C6 -16 12 -22 11 -33C10 -42 7 -46 3 -48.7Z',dark(c,.2))+ell(0,-32,8,8,fill)
    if label:
        w=textw(label,ls)+22; o+=rect(-w/2,-82,w,26,fill,13)+text(0,-64.5,label,ls,lc,font,600,'middle')
    return g(o,x=X,y=Y,s=s,id='pin '+(label or ''))
def textw(s,size):
    """Approximate rendered width; Thai upper/lower marks take none."""
    z=set('\u0e31\u0e34\u0e35\u0e36\u0e37\u0e38\u0e39\u0e3a\u0e47\u0e48\u0e49\u0e4a\u0e4b\u0e4c\u0e4d\u0e4e'); return sum(0 if ch in z else .28 if ch in ' .,ilI|:' else .56 for ch in s)*size
def avatar(X,Y,r=16,skin='#f2c19a',hair='#3a2a2a',shirt='#ff7a5c',bg='#ffe3d8',ring='#ffffff',id='av'):
    """Little face. Give every call a unique id (clip path)."""
    c=clip(id,ell(0,0,r),ell(0,0,r,r,bg),ell(0,r*1.05,r*.8,r*.55,shirt),ell(0,-r*.02,r*.5,r*.54,skin),path(f'M{f(-r*.56)} {f(r*.02)}Q{f(-r*.62)} {f(-r*.75)} 0 {f(-r*.74)}Q{f(r*.62)} {f(-r*.75)} {f(r*.56)} {f(r*.02)}Q{f(r*.4)} {f(-r*.32)} {f(-r*.05)} {f(-r*.36)}Q{f(-r*.42)} {f(-r*.3)} {f(-r*.56)} {f(r*.02)}Z',hair),ell(-r*.18,r*.06,r*.055,r*.075,'#2b2140'),ell(r*.18,r*.06,r*.055,r*.075,'#2b2140'),path(f'M{f(-r*.13)} {f(r*.24)}Q0 {f(r*.36)} {f(r*.13)} {f(r*.24)}',stroke='#a8513e',sw=max(1,r*.07)))
    return g(ell(0,0,r+2,r+2,ring),c,x=X,y=Y)
def pill(x,y,s,size=14,fill='#fff',color='#111',font='IBM Plex Sans Thai',w=600,px=16,h=None,stroke=None,dot=None):
    """Returns (svg, width)."""
    h=h or size*2.4; W=textw(s,size)+px*2+(size if dot else 0)
    return rect(x,y,W,h,fill,h/2,stroke)+(ell(x+px+size*.3,y+h/2,size*.34,None,dot) if dot else '')+text(x+px+(size if dot else 0),y+h/2+size*.36,s,size,color,font,w), W
def statusbar(c='#111',w=390,font='IBM Plex Sans Thai'):
    return text(32,34,'9:41',15,c,font,600)+rect(w-54,23,24,12,'none',3.5,c,1.3)+rect(w-52,25,17,8,c,2)+path(f'M{w-82} 33V29M{w-76} 33V26M{w-70} 33V23',stroke=c,sw=3)
def homebar(c='#111',w=390,h=844): return rect(w/2-67,h-13,134,5,c,2.5)

# ---------- Thailand: rough lon/lat outline for tile maps
TH=[(98.0,19.7),(98.9,19.75),(99.5,20.15),(100.1,20.45),(100.5,20.15),(100.5,19.5),(101.2,19.55),(101.2,18.6),(100.95,17.6),(101.6,17.85),(102.1,18.2),(102.7,17.95),(103.3,18.4),(104.0,18.3),(104.75,17.4),(104.75,16.5),(105.4,15.9),(105.6,15.3),(105.5,14.4),(104.2,14.35),(103.0,14.25),(102.4,13.6),(102.75,12.6),(102.9,11.75),(102.2,12.2),(101.7,12.65),(100.9,12.6),(100.9,13.4),(100.3,13.5),(100.0,13.2),(100.0,12.2),(99.6,11.5),(99.2,10.4),(99.2,9.35),(99.9,9.2),(100.3,8.3),(100.6,7.2),(101.6,6.9),(102.1,6.2),(101.1,5.65),(100.2,6.5),(99.7,6.8),(99.0,7.8),(98.3,7.8),(98.25,8.6),(98.7,10.2),(99.3,11.2),(99.6,11.9),(99.1,13.2),(98.2,15.1),(98.6,16.2),(97.7,17.8),(97.4,18.5)]
PLACES={'เชียงใหม่':(98.98,18.79),'เชียงราย':(99.83,19.91),'น่าน':(100.77,18.78),'ปาย':(98.44,19.36),'เลย':(101.7,17.4),'อยุธยา':(100.57,14.35),'กรุงเทพ':(100.5,13.75),'กาญจนบุรี':(99.2,14.3),'เขาใหญ่':(101.4,14.5),'หัวหิน':(99.8,12.57),'เกาะช้าง':(102.4,12.1),'เกาะสมุย':(100.0,9.5),'กระบี่':(98.92,8.07),'ภูเก็ต':(98.35,7.9),'อุบลราชธานี':(104.85,15.24),'ขอนแก่น':(102.83,16.43)}
def inside(x,y,P=TH):
    c=False
    for i in range(len(P)):
        (a,b),(p,q)=P[i],P[i-1]
        if (b>y)!=(q>y) and x<(p-a)*(y-b)/(q-b)+a: c=not c
    return c

# ---------- output
def svg(w,h,body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'
def preview(screens,prefix,gap=40):
    """screens: {name:(w,h,body)}. Writes out/<prefix>-<name>.svg + FigCraft-rendered png for each."""
    for n,(w,h,b) in screens.items():
        p=f'{HERE}/out/{prefix}-{n}'; open(p+'.svg','w').write(svg(w,h,b))
        r=subprocess.run([CLI,'convert',p+'.svg',p+'.png'],capture_output=True,text=True); print(n,(r.stdout+r.stderr).strip()[-300:])
