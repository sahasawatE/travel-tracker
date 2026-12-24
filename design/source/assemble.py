import importlib,sys,json,subprocess
from lib import *
INK='#1b2130'; SUB='#4c5566'; P='IBM Plex Sans Thai'
INFO={
'a':dict(name='เกาะของเรา',q='ไปกับใคร',font='Mali',pal=['#7fd3e6','#7cc56b','#f7dc9b','#ff6b4f','#ffb727','#2f9fd0'],
 idea=['แต่ละกลุ่มคือ 1 เกาะ ไปเที่ยวเพิ่มเมื่อไร','เกาะก็มีของงอกเพิ่ม'],
 fit=['อยากเน้นความผูกพันของแต่ละกลุ่ม','และชอบสะสมให้เกาะโตขึ้น'],
 cost=['ตำแหน่งบนเกาะไม่ตรงกับแผนที่จริง','ต้องวาดแลนด์มาร์กเพิ่มเรื่อยๆ'],
 anim=['หมุดตก เกาะยวบ','แลนด์มาร์กเด้งขึ้นจากพื้น'],
 perf=['เบา: เกาะเป็นภาพนิ่งแยกชั้น','ขยับด้วย CSS transform'],
 mob=['ปัดซ้ายขวาเปลี่ยนเกาะ'],work='ปานกลาง'),
'b':dict(name='แผนที่ตัวต่อ',q='ไปที่ไหน',font='IBM Plex Sans Thai',pal=['#2444c4','#f3f5ff','#ff5c9a','#ffc52e','#22cf9d','#101a4d'],
 idea=['แผนที่ไทยจากตัวต่อหกเหลี่ยม','ที่ไหนเคยไปจะนูนเป็นสีของกลุ่ม 1 ชั้น = 1 ทริป'],
 fit=['อยากปักหมุดบนแผนที่จริง','และเห็นว่าเหลือที่ไหนยังไม่เคยไป'],
 cost=['ช่องไม่ตรงเส้นเขตจังหวัดจริงเป๊ะ','ทริปต่างประเทศต้องทำแผนที่เพิ่ม'],
 anim=['ตัวต่อถูกกดแล้วเด้งเป็นสี','ช่องข้างๆ กระเพื่อมตาม'],
 perf=['เบา: ราว 80 ช่อง วาดบน canvas เดียว','วาดใหม่เฉพาะตอนขยับ'],
 mob=['ประเทศไทยทรงสูง พอดีจอแนวตั้ง'],work='ปานกลาง'),
'c':dict(name='สมุดป๊อปอัป',q='เกิดอะไรขึ้น',font='IBM Plex Sans Thai Looped',pal=['#1d5a4c','#fbfcf9','#e4472e','#f4b62c','#4f8fd0','#4f9a5b'],
 idea=['1 ทริปคือ 1 หน้าสมุด','เปิดหน้าแล้วฉากกระดาษตั้งขึ้นมา'],
 fit=['อยากเขียนเล่าเรื่องและเก็บรูป','มากกว่าดูแผนที่'],
 cost=['แผนที่กลายเป็นตัวรอง','ฉากสวยทุกหน้าต้องใช้ภาพประกอบเยอะที่สุด'],
 anim=['พลิกหน้า ชั้นกระดาษ','ตั้งขึ้นทีละชั้น'],
 perf=['เบา: ราว 8 ชั้นต่อหน้า ใช้ CSS 3D','โหลดแค่หน้าที่เปิดกับหน้าข้างๆ'],
 mob=['ปัดพลิกหน้าเหมือนสมุดจริง'],work='สูง (งานภาพ)'),
'd':dict(name='รถไฟสายความทรงจำ',q='ไปเมื่อไร',font='Sarabun',pal=['#0e2238','#1f4a63','#3f8a78','#ff7d6b','#ffd05a','#6fd6ff'],
 idea=['ทุกทริปคือ 1 สถานี เรียงตามเวลา','เลื่อนจอแล้วรถไฟวิ่งย้อนอดีต'],
 fit=['อยากย้อนดูชีวิตเป็นเส้นเวลา','และชอบบรรยากาศอบอุ่นยามเย็น'],
 cost=['หาทริปจากสถานที่ได้ช้า','แผนที่จริงเหลือแค่มุมเล็กๆ'],
 anim=['รถไฟเบรกเข้าสถานี','ไฟติด ผู้โดยสารลงมา'],
 perf=['หนักสุดใน 4 แบบ: ฉากยาวตามจำนวนทริป','ต้องโหลดและทิ้งฉากเป็นช่วงๆ'],
 mob=['เลื่อนขึ้นลงคือการเดินทาง'],work='สูง (งานระบบ)'),
}
PICK='b'
def L(ls,x,y,size=20,fill=INK,w=400,lh=1.5): return lines(x,y,ls,size,lh,fill=fill,font=P,w=w)
def overview(S):
    W=2880; o=rect(0,0,W,2150,'#e9ecf0')
    o+=text(64,118,'Trip Tracker: เลือกทิศทางก่อนเริ่มทำ',60,INK,P,700)+text(64,172,'ทั้ง 4 แบบใช้ข้อมูลทริปชุดเดียวกัน ต่างกันที่เปิดแอปมาแล้วเห็นอะไรเป็นอย่างแรก',28,SUB,P)
    rows=[('เหมาะถ้า','fit'),('สิ่งที่ต้องแลก','cost'),('แอนิเมชันเด่น','anim'),('ความลื่น','perf')]
    for i,k in enumerate('abcd'):
        d=INFO[k]; x=64+i*704; s=S[k]; c=''
        if k==PICK: c+=rect(x-24,220,688,1890,'#ffffff',28)
        c+=text(x,290,k.upper(),44,INK,P,700)+text(x+48,290,d['name'],44,INK,P,700)
        c+=text(x,332,f'เห็นก่อนว่า “{d["q"]}”',24,SUB,P,600)
        if k==PICK: c+=pill(x+640-150,254,'แนะนำ',20,INK,'#ffffff',P,600,px=36)[0]
        c+=clip(f'ov{k}d',rect(x,364,640,400,'#000',16),g(s['desktop'][2],x=x,y=364,s=.5))
        c+=clip(f'ov{k}m',rect(x,788,260,562.7,'#000',26),g(s['mobile_home'][2],x=x,y=788,s=2/3))
        c+=clip(f'ov{k}t',rect(x+284,788,260,562.7,'#000',26),g(s['mobile_trip'][2],x=x+284,y=788,s=2/3))
        c+=L(d['idea'],x,1410,24,INK,600)
        y=1506
        for t,key in rows: c+=text(x,y,t,18,SUB,P,600)+L(d[key],x,y+32,22); y+=122
        c+=text(x,y,'บนมือถือ',18,SUB,P,600)+L(d['mob'],x,y+32,22)
        o+=g(c,id=f'{k.upper()} {d["name"]}')
    return (W,2150,o)
def info(k):
    d=INFO[k]; o=rect(0,0,860,340,'#ffffff')
    for i,c in enumerate(d['pal']): o+=rect(40+i*64,40,64,64,c,0)+(rect(40+i*64,40,64,64,'none',0,'#d5dae1') if c in('#fbfcf9','#f3f5ff') else '')
    o+=text(456,72,'กขค ทริป Aa 123',34,INK,d['font'],700)+text(456,102,d['font'],16,SUB,P)
    for j,(t,key) in enumerate([('เหมาะถ้า','fit'),('สิ่งที่ต้องแลก','cost'),('ความลื่น','perf')]):
        x,y=[(40,156),(456,156),(40,256)][j]; o+=text(x,y,t,15,SUB,P,600)+L(d[key],x,y+27,18)
    o+=text(456,256,'แรงที่ต้องใช้ทำ',15,SUB,P,600)+text(456,283,d['work'],18,INK,P)
    return (860,340,o)
def main(keys='abcd',out=None):
    S={k:importlib.import_module('c_'+k).SCREENS for k in keys}
    cmds=[]; add=lambda c,**p:cmds.append({'command':c,'params':p})
    def put(nm,scr,x,y):
        w,h,b=scr; p=f'{HERE}/out/_{len(cmds)}.svg'; q=f'{HERE}/out/{nm}.svg'; open(q,'w').write(svg(w,h,b)); add('file.import',path=q,x=x,y=y)
    pg='#e9ecf0'
    add('page.rename',name='ภาพรวม 4 แนวทาง'); add('page.setBackground',color=pg); put('ภาพรวม',overview(S),0,0)
    for k in keys:
        n=f'{k.upper()} {INFO[k]["name"]}'; add('page.add',name=n); add('page.setBackground',color=pg)
        for lab,key,x,y in [('หน้าหลัก เดสก์ท็อป','desktop',0,0),('หน้าหลัก มือถือ','mobile_home',1360,0),('หน้าทริป มือถือ','mobile_trip',1830,0),('แอนิเมชัน','motion',0,904)]: put(f'{k.upper()} {lab}',S[k][key],x,y)
        put(f'{k.upper()} สรุปแนวทาง',info(k),1360,904)
    add('page.select',index=0); add('file.fontReport')
    json.dump(cmds,open(f'{HERE}/run.json','w'),ensure_ascii=False)
    r=subprocess.run([CLI,'run',f'{HERE}/run.json','--out',out,'--strict'],capture_output=True,text=True)
    for l in r.stdout.splitlines():
        if '"ok":false' in l or 'warnings' in l or 'missing' in l: print(l[:400])
    print(r.returncode,r.stderr[-800:])
if __name__=='__main__': main(out=sys.argv[1])
