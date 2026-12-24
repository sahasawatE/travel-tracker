import json,subprocess,sys
from lib import *
import c_b,c_b2
S={**c_b.SCREENS,**c_b2.SCREENS}
P='IBM Plex Sans Thai'; cmds=[]; add=lambda c,**p:cmds.append({'command':c,'params':p})
def page(name,rows,first):
    if first: add('page.rename',name=name)
    else: add('page.add',name=name)
    add('page.setBackground',color='#e9ecf0'); y=0
    for title,items in rows:
        add('text.create',text=title,x=0,y=y,props={'fontFamily':P,'fontSize':32,'fontWeight':700}); y+=72; x=0
        for lab,k in items:
            w,h,b=S[k]; p=f'{HERE}/out/{lab}.svg'; open(p,'w').write(svg(w,h,b)); add('file.import',path=p,x=x,y=y); x+=w+72
        y+=h+110
page('มือถือ',[('ดูแผนที่และทริป',[('1 หน้าหลัก','mobile_home'),('2 กรองกลุ่ม','filter'),('3 จังหวัดที่ไปหลายครั้ง','province'),('4 หน้าทริป','mobile_trip')]),
 ('เพิ่มทริป',[('5 เลือกจังหวัด','add_place'),('6 ใส่รายละเอียด','add_detail')]),
 ('เริ่มใช้และชวนคน',[('7 เข้าสู่ระบบ','login'),('8 เริ่มใช้ครั้งแรก','empty'),('9 หน้ากลุ่ม','group'),('10 รับคำชวน','invite')])],True)
page('เดสก์ท็อป',[('ดูแผนที่และทริป',[('11 หน้าหลักเดสก์ท็อป','desktop'),('12 หน้าทริปเดสก์ท็อป','desk_trip')]),('เพิ่มทริป',[('13 เพิ่มทริปเดสก์ท็อป','desk_add')]),('แอนิเมชันเพิ่มทริป',[('14 แอนิเมชันเพิ่มทริป','motion')])],False)
add('page.select',index=0); json.dump(cmds,open('run2.json','w'),ensure_ascii=False)
r=subprocess.run([CLI,'run','run2.json','--out',sys.argv[1],'--strict'],capture_output=True,text=True)
print(r.returncode,r.stderr[-400:],[l[:300] for l in r.stdout.splitlines() if '"ok":false' in l or 'warnings' in l])
