# プロの12球団（オリジナル名）の旗を描く（300×200 の SVG。`public/look/clubs/<愛称>.svg`）。
#   python3 tools/club-flags.py <字のフォルダ> public/look/clubs
# 球団名の字が主役（2026-12-26 いしだ「本物は球団名を上手くグラフィック化している」）。字の形を曲げて、切って、重ねて、1枚の図柄にする。
# 球団ごとに構図を変える。実在の球団のマーク・字体・旗の図柄は写さず、色と連想するもの（縞・星・縦縞など）だけをほんのり入れる（2026-12-26 いしだ）。どの名前に出すかは `src/names/teamLogos.js` の FLAG_ART。
# 字のフォルダ: `npm pack @fontsource/<名前>` を `<字のフォルダ>/<tgz の名前>/` に広げたもの（使う字は下の word('…', '<名前>') 。どれも OFL。
#   配るのは描いた形だけで、字のファイルは入れない）。要るもの: pip install fonttools brotli shapely
import math,glob,sys
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely.geometry import Polygon,LineString,box,Point,MultiPolygon
from shapely.ops import unary_union
from shapely import affinity as A, transform
F=sys.argv[1] if len(sys.argv)>1 else ''
cache={}
def font(n):
    if n not in cache:
        f=TTFont(glob.glob(f'{F}/fontsource-{n.rsplit("@",1)[0]}-[0-9]*/package/files/*-latin-{n.rsplit("@",1)[1] if "@" in n else 400}-normal.woff2')[0]); cache[n]=(f,f.getGlyphSet(),f.getBestCmap())
    return cache[n]
def glyph(n,ch):
    f,gs,cm=font(n);p=DecomposingRecordingPen(gs);g=gs[cm[ord(ch)]];g.draw(p);cs=[];cur=[]
    def pt(q):cur.append(q)
    for op,a in p.value:
        if op=='moveTo':cur=[a[0]]
        elif op=='lineTo':pt(a[0])
        elif op=='qCurveTo':
            pts=list(a);s=cur[-1]
            for i in range(len(pts)-1):
                c=pts[i];e=pts[i+1] if i==len(pts)-2 else((c[0]+pts[i+1][0])/2,(c[1]+pts[i+1][1])/2)
                for k in range(1,9):
                    t=k/8;pt(((1-t)**2*s[0]+2*t*(1-t)*c[0]+t*t*e[0],(1-t)**2*s[1]+2*t*(1-t)*c[1]+t*t*e[1]))
                s=e
        elif op=='curveTo':
            s=cur[-1];c,d,e=a
            for k in range(1,11):
                t=k/10;u=1-t;pt(tuple(u**3*s[i]+3*u*u*t*c[i]+3*u*t*t*d[i]+t**3*e[i] for i in(0,1)))
        elif op in('closePath','endPath'):
            if len(cur)>2:cs.append(cur)
    # 塗りは向きの合計（non-zero）
    def ar(c):return sum(c[i-1][0]*c[i][1]-c[i][0]*c[i-1][1] for i in range(len(c)))
    if not cs:return Polygon(),g.width
    sg=math.copysign(1,ar(max(cs,key=lambda c:abs(ar(c)))))
    pos=unary_union([Polygon(c).buffer(0) for c in cs if ar(c)*sg>0]);neg=[Polygon(c).buffer(0) for c in cs if ar(c)*sg<=0]
    return (pos.difference(unary_union(neg)) if neg else pos),g.width
def letters(t,n,track=0):
    x=0;o=[]
    for ch in t:
        g,w=glyph(n,ch);o.append(A.scale(A.translate(g,x,0),1,-1,origin=(0,0)));x+=w+track
    return o
def word(t,n,track=0):return unary_union(letters(t,n,track))
def fitb(g,x,y,w,h=None):
    a,b,c,d=g.bounds;sx=w/(c-a);sy=sx if h is None else h/(d-b)
    return A.translate(A.scale(A.translate(g,-a,-b),sx,sy,origin=(0,0)),x,y)
def warp(g,fn,step=2.0):
    g=g.segmentize(step)
    return transform(g,lambda pts:[fn(x,y) for x,y in pts]).buffer(0)
def env(g,top,bot):
    """箱の上下の辺を曲線 top(t)・bot(t) に置きかえる（t は左から 0〜1）"""
    a,b,c,d=g.bounds
    def f(x,y):
        t=(x-a)/(c-a);v=(y-b)/(d-b);p,q=top(t),bot(t);return x,p+(q-p)*v
    return warp(g,f)
def skew(g,deg):return A.skew(g,xs=-deg,origin=(150,100))
def out(g,r):return g.buffer(r,join_style='mitre',mitre_limit=2.2)
def ext(g,dx,dy,n=24):
    """斜めの厚み"""
    return unary_union([A.translate(g,dx*i/n,dy*i/n) for i in range(n+1)])
W=box(0,0,300,200)
K=.7 # 図柄の大きさ。端まで詰めず、周りに地の色を残す（2026-12-26 いしだ「もう少し、小さく」「もう少し小さく」）
def Z(g,cy=100,cx=150):return A.scale(g,K,K,origin=(cx,cy))
def P(*p):return Polygon(p)
def star(cx,cy,r,k=.42,n=5,rot=-90):return Polygon([(cx+(r if i%2==0 else r*k)*math.cos(math.radians(rot+180/n*i)),cy+(r if i%2==0 else r*k)*math.sin(math.radians(rot+180/n*i))) for i in range(2*n)])
def rays(cx,cy,n,off=0,R=420):
    return unary_union([P((cx,cy),(cx+R*math.cos(2*math.pi*(i+off)/n),cy+R*math.sin(2*math.pi*(i+off)/n)),(cx+R*math.cos(2*math.pi*(i+.5+off)/n),cy+R*math.sin(2*math.pi*(i+.5+off)/n))) for i in range(n)])
def curve(f,a,b,n=60):return [f(a+(b-a)*i/n) for i in range(n+1)]

def guardians():   # 城壁: 字の上が狭間になった大きなアーチの語。下は門
    o='#ff6a13';k='#111c2e';w='#fff4e2'
    g=fitb(word('GUARDIANS','alfa-slab-one',10),16,60,268,80)
    g=env(g,lambda t:78-34*math.sin(math.pi*t),lambda t:146-6*math.sin(math.pi*t))
    wall=unary_union([Polygon(curve(lambda t:(300*t,64-38*math.sin(math.pi*t)),0,1)+[(300,200),(0,200)])])
    tops=[]
    for i in range(9):
        t=(i+.5)/9;x=300*t;y=64-38*math.sin(math.pi*t);tops.append(A.rotate(box(x-9.5,y-15,x+9.5,y+8),-math.degrees(math.atan(38*math.pi/300*math.cos(math.pi*t))),origin=(x,y)))
    wall=wall.union(unary_union(tops))
    gate=unary_union([box(x-7,172,x+7,200).union(Point(x,172).buffer(7)) for x in(70,110,190,230)]+[box(134,168,166,200).union(Point(150,168).buffer(16))])
    return o,[(wall,k),(Z(out(g,5.5),104),o),(Z(g,104),w),(gate,o)]
def titans():     # 巨大な T の屋根の下に、奥から手前へ伸びる字
    y='#ffd400';k='#15130f';r='#e4002b'
    g=letters('ITANS','anton',14);g=unary_union(g);g=fitb(g,92,64,192,96)
    g=env(g,lambda t:66-6*t,lambda t:118+58*t)
    T=unary_union([P((12,22),(290,8),(290,48),(12,58)),P((30,40),(76,40),(86,186),(18,186))])
    stripes=unary_union([P((x0,y0-h),(x1,y0+d),(x0,y0+h)) for y0,h in((22,9),(60,10),(100,10),(140,10),(178,9)) for x0,x1,d in((0,40,7),(300,264,-7))])
    return y,[(stripes,k),(Z(ext(T.union(g),-7,7)),r),(Z(T.union(g)),k)]
def blazers():    # 炎の尾を引く筆記体
    b='#0a3fb5';w='#ffffff';a='#ff5a1f';y='#ffc53d'
    g=fitb(word('Blazers','kaushan-script'),22,42,250,96);g=A.rotate(g,-9,origin=(150,100))
    def tail(k,s):return Polygon([(18+s,168),(110,150-k),(210,128-k),(292,92-k),(262,118-k*.4),(290,116-k*.3),(246,138-k*.2),(272,142),(196,156),(214,166),(120,166)])
    t=tail(4,0)
    return b,[(P((0,200),(0,120),(300,20),(300,200)),'#072c85'),(star(254,44,20),w),(star(218,30,8),a),(star(282,82,6),w),(Z(out(t,5)),w),(Z(t),a),(Z(A.scale(t,.72,.45,origin=(60,164))),y),(Z(ext(out(g,5),3,4)),'#051d5c'),(Z(out(g,4.5)),a),(Z(g),w)]
def cruisers():   # 船首のように反り上がる字。左は速さの線に流れる
    r='#d3122a';w='#ffffff';n='#8f0718'
    g=fitb(word('CRUISERS','russo-one',6),44,50,238,90);g=env(g,lambda t:86-44*t**1.6,lambda t:146-4*t);g=skew(g,14)
    ln=[(98,7),(114,7),(130,7)]
    cuts=unary_union([P((-20,y),(150,y-3),(-20,y+h)) for y,h in ln])
    sp=unary_union([P((-120,y),(x,y-1),(x-12,y+h+1),(-120,y+h)) for (y,h),x in zip([(89,8),(105,8),(121,8),(137,7)],[58,54,50,46])])
    wave=lambda o,a,q:Polygon(curve(lambda t:(300*t,o-12*t+a*math.sin(t*math.pi*q)),0,1,120)+[(300,200),(0,200)])
    body=g.difference(cuts).union(sp)
    return r,[(rays(300,40,20),'#b90d22'),(wave(162,5,7),w),(wave(171,5,7),n),(wave(184,4,9),w),(wave(190,4,9),r),(Z(ext(out(body,2),0,6),96),n),(Z(body,96),w)]
def dynamos():    # 歯車になった D から、帯に乗って語が走る
    b='#0a3a9c';w='#ffffff';k='#06163f';y='#dfe8f7'
    cx,cy=74,100
    gear=Point(cx,cy).buffer(80)
    for i in range(12):gear=gear.union(A.rotate(P((cx-14,cy-76),(cx+14,cy-76),(cx+9,cy-99),(cx-9,cy-99)),30*i+15,origin=(cx,cy)))
    D=fitb(word('D','bowlby-one'),26,46,94,108)
    s=fitb(word('YNAMOS','russo-one',4),163,72,127,58);s=env(s,lambda t:70+6*t,lambda t:136-8*t)
    bar=P((78,58),(420,64),(420,140),(78,148))
    return b,[(Z(g,100),c) for g,c in[(bar,y),(P((78,64),(420,70),(420,134),(78,142)),k),(gear,y),(Point(cx,cy).buffer(67),k),(ext(D,-4,5),'#d7182a'),(D,w),(s,w),(box(170,154,420,160),y),(box(196,166,420,170),y),(box(222,176,420,179),y)]]
def sparks():     # 稲妻で上下に割れてずれた字
    g0='#00793f';w='#ffffff';y='#e5243b';k='#0a1c48'
    g=fitb(word('SPARKS','archivo-black',-10),24,36,250,128);g=skew(g,9)
    z=[(-70,140),(128,92),(120,112),(370,49.5)]
    up=Polygon(z+[(370,-70),(-70,-70)]);dn=Polygon(z+[(370,300),(-70,300)])
    U=A.translate(g.intersection(up),6,-7);L=A.translate(g.intersection(dn),-6,7)
    bolt=Polygon([(-70,137),(134,84),(127,104),(370,45),(370,54.5),(114,119),(121,99),(-70,145)])
    return g0,[(Z(g),c) for g,c in[(Polygon(z+[(370,300),(-70,300)]),k),(ext(U,-3,4),k),(U,w),(ext(L,-3,4),g0),(L,w),(out(bolt,2.5),w),(bolt,y)]]
def breakers():   # 波の形に盛り上がって砕ける字
    n='#0b1a3f';w='#ffffff';c='#173a78';g0='#c9a24a'
    top=lambda t:104-70*math.exp(-((t-.78)/.26)**2)
    g=fitb(word('BREAKERS','anton',8),14,40,272,100);g=env(g,top,lambda t:158-6*math.sin(t*math.pi*2.2))
    crest=Polygon(curve(lambda t:(300*t,top(t)-13),0,1,80)+[(300,200),(0,200)])
    foam=Polygon(curve(lambda t:(300*t,163-6*math.sin(t*math.pi*2.2)),0,1,80)+[(300,200),(0,200)])
    foam2=Polygon(curve(lambda t:(300*t,176+5*math.sin(t*math.pi*4)),0,1,80)+[(300,200),(0,200)])
    return n,[(Point(62,52).buffer(30),g0),(A.translate(crest,0,-6),g0),(crest,c),(Z(g,118),w),(foam,g0),(A.translate(foam,0,5),n),(foam2,c)]
def hurricanes(): # 渦に巻き込まれる語
    y='#f6b800';k='#14110b';w='#ffffff'
    cx,cy=150,100;arms=[]
    for a in range(5):
        p=[];q=[]
        for i in range(70):
            t=i/69;r=10+230*t**1.25;th=2*math.pi*a/5+3.3*(1-t)**1.5
            p.append((cx+r*math.cos(th),cy+r*math.sin(th)*.8));q.append((cx+r*math.cos(th+.62),cy+r*math.sin(th+.62)*.8))
        arms.append(Polygon(p+q[::-1]).buffer(0))
    g=fitb(word('HURRICANES','anton',10),10,60,280,80)
    g=env(g,lambda t:100-22-46*abs(2*t-1)**1.7,lambda t:100+22+46*abs(2*t-1)**1.7)
    def tw(x,y0):
        d=(x-150)/150;return x,y0-26*math.sin(d*math.pi/2)*(1-.25*abs(d))
    g=warp(g,tw)
    return y,[(unary_union(arms),'#eda800'),(unary_union([box(0,12,300,20),box(0,25,300,28),box(0,172,300,175),box(0,180,300,188)]),k),(Z(out(g,6)),w),(Z(g),k)]
def lancers():    # L が槍になって語を貫く
    n='#0b2a5b';w='#ffffff';s='#7fd0ff';r='#e8313a'
    L=P((34,26),(70,26),(52,136),(16,136))
    g=fitb(word('ANCERS','racing-sans-one',10),72,56,186,64);g=skew(g,4)
    sp=P((10,138),(226,138),(220,128),(294,146),(212,168),(219,157),(6,157))
    fl=P((74,20),(196,20),(180,32),(192,44),(70,44))
    return n,[(P((0,200),(300,120),(300,200)),'#071b3d'),(Z(ext(unary_union([L,g,sp]),4,6),96),r),(Z(unary_union([L,sp]),96),w),(Z(g,96),w),(Z(fl,96),s)]
def emperors():   # 字の頭が王冠の山になる
    c='#8c0f1f';g0='#f4c430';w='#fff6e0';k='#3b0510'
    def tooth(t):
        u=(t*4)%1;return 96-46*(1-abs(2*u-1))*(.72+.28*math.sin(math.pi*t))
    g=fitb(word('EMPERORS','ultra',4),24,60,252,80)
    g=env(g,lambda t:tooth(t)+4,lambda t:142+8*math.sin(math.pi*t))
    cr=Polygon(curve(lambda t:(16+268*t,tooth(t)-9),0,1,120)+curve(lambda t:(284-268*t,160+8*math.sin(math.pi*t)),0,1))
    jew=unary_union([Point(16+268*(i+.5)/4,tooth((i+.5)/4)-15).buffer(7.5) for i in range(4)])
    b=Polygon(curve(lambda t:(22+256*t,166+8*math.sin(math.pi*t)),0,1)+curve(lambda t:(278-256*t,180+8*math.sin(math.pi*t)),0,1))
    wing=unary_union([P((sx,y0),(sx+d*l,y0+6),(sx,y0+9)) for sx,d in((0,1),(300,-1)) for y0,l in((62,44),(80,38),(98,32),(116,26))])
    return c,[(wing,'#b5182d')]+[(Z(q),h) for q,h in((cr,g0),(jew,g0),(b,g0),(g,k))]
def mirage():     # 水平線に映って、ほどけていく字
    d='#15161a';w='#f7f7f5';p='#d6152c';t0='#aeb4bd'
    g=fitb(word('MIRAGE','big-shoulders-display@900',14),24,30,252,76)
    m=A.scale(g,1,-.86,origin=(150,109))
    cuts=unary_union([box(0,y,300,y+h) for y,h in((117,2),(126,3),(136,4),(147,5.5),(159,7),(172,9))])
    def wob(x,y):return x+5*math.sin((y-112)/7),y
    m=warp(m,wob).difference(cuts)
    sun=Point(150,106).buffer(82).intersection(box(0,0,300,106))
    pin=unary_union([box(x,0,x+1.4,200) for x in range(10,300,20)])
    return d,[(pin,'#3a3d45'),(Z(sun,106),p),(box(0,105,300,109),t0),(Z(m,107),t0),(Z(g,106),w)]
def frontiers():  # 地平へ伸びる道の遠近の字と、山の稜線
    b='#0067b1';w='#ffffff';k='#082b52';y='#ffcc33'
    g=fitb(word('FRONTIERS','saira-extra-condensed@900',6),0,0,300,100)
    # 台形の遠近: 上が遠い
    def pr(x,y0):
        v=y0/100;s=.52+.5*v;return 150+(x-150)*s*.95,96+(v**1.25)*92
    g=warp(g,pr)
    mt=P((0,96),(38,58),(56,72),(104,18),(134,54),(152,40),(196,78),(222,60),(300,96))
    sn=P((104,18),(134,54),(120,50),(110,60),(100,48),(88,56),(82,43)).union(P((38,58),(56,72),(44,70),(36,76),(26,70)))
    return b,[(star(226,42,26,.52,7),y),(mt,k),(sn,w),(box(0,92,300,200),w),(Z(g,140),k)]
CL={f.__name__:f for f in(guardians,titans,blazers,cruisers,dynamos,sparks,breakers,hurricanes,lancers,emperors,mirage,frontiers)}
def d(g):
    g=g.intersection(W).simplify(.12);o=''
    for p in getattr(g,'geoms',[g]):
        if p.geom_type!='Polygon' or p.area<.3:continue
        for r in [p.exterior,*p.interiors]:
            c=list(r.coords)[:-1];o+='M'+'L'.join(f'{round(x,1):g} {round(y,1):g}' for x,y in c)+'Z'
    return o
if __name__=='__main__':
    od=sys.argv[2]
    for k,f in CL.items():
        bg,ls=f()
        s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><path fill="{bg}" d="M0 0H300V200H0Z"/>'+''.join(f'<path fill="{c}" fill-rule="evenodd" d="{d(g)}"/>' for g,c in ls)+'</svg>\n'
        open(f'{od}/{k}.svg','w').write(s);print(k,len(s))
